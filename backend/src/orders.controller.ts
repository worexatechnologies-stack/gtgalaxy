import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  NotFoundException,
  Param,
  Patch,
  Post,
  Query,
  Req,
  StreamableFile,
  UploadedFile,
  UseGuards,
  UseInterceptors,
} from "@nestjs/common";
import { FileInterceptor } from "@nestjs/platform-express";
import { memoryStorage } from "multer";
import type { MemberOrder, OrderStatus } from "@prisma/client";
import { AuthRequest, Roles, RolesGuard, SessionGuard } from "./security";
import { CacheService } from "./cache.service";
import { PrismaService } from "./prisma.service";
import { RealtimeService } from "./realtime.service";

const ORDER_FLOW: OrderStatus[] = ["NEW", "PREPARING", "SERVED", "COMPLETED"];
const ACTIVE_STATUSES: OrderStatus[] = ["NEW", "PREPARING", "SERVED"];
const MAX_MENU_PHOTO_BYTES = 5 * 1024 * 1024;
const ALLOWED_MENU_PHOTO_TYPES = ["image/jpeg", "image/png", "image/webp"];
const MENU_CACHE_KEYS = ["menu:available:v2", "menu:available", "public:overview", "public:menu"];
type UploadedPhotoFile = { originalname: string; mimetype: string; size: number; buffer: Buffer };
const MENU_PUBLIC_SELECT = {
  id: true,
  name: true,
  description: true,
  category: true,
  price: true,
  imageUrl: true,
  isAvailable: true,
  createdAt: true,
} as const;

type SerializedOrderItem = {
  id?: string;
  menu_item_id?: string;
  item_name: string;
  quantity: number;
  unit_price?: number;
  line_total?: number;
};

type OrderWithUser = MemberOrder & {
  user?: { profilePhotoUrl: string | null } | null;
};

function classifyZone(tableLabel: string): "VIP" | "NORMAL" | "LOUNGE" {
  const upper = tableLabel.toUpperCase();
  if (upper.startsWith("VIP") || /\bVIP\b/.test(upper)) return "VIP";
  if (upper.includes("LOUNGE") || upper.includes("BAR")) return "LOUNGE";
  return "NORMAL";
}

function parseOrderItems(raw: unknown): SerializedOrderItem[] {
  if (!Array.isArray(raw)) return [];
  return raw.filter(
    (entry): entry is SerializedOrderItem =>
      Boolean(entry) &&
      typeof entry === "object" &&
      typeof (entry as SerializedOrderItem).item_name === "string" &&
      typeof (entry as SerializedOrderItem).quantity === "number"
  );
}

function statusTimestampPatch(status: OrderStatus, now: Date) {
  if (status === "PREPARING") return { preparingAt: now };
  if (status === "SERVED") return { servedAt: now };
  if (status === "COMPLETED") return { completedAt: now };
  return {};
}

@Controller("api")
@UseGuards(SessionGuard, RolesGuard)
export class OrdersController {
  constructor(
    private readonly prisma: PrismaService,
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService
  ) {}

  @Get("orders")
  @Roles("KITCHEN_STAFF", "SUPER_ADMIN")
  async getAllOrders(
    @Query("status") statusParam?: string,
    @Query("zone") zoneParam?: string,
    @Query("category") categoryParam?: string,
    @Query("search") searchParam?: string,
    @Query("date") dateParam?: string,
    @Query("dateFrom") dateFromParam?: string,
    @Query("dateTo") dateToParam?: string,
    @Query("sortBy") sortByParam?: string,
    @Query("sortDir") sortDirParam?: string,
    @Query("page") pageParam?: string,
    @Query("limit") limitParam?: string
  ) {
    const [allOrders, menuItems] = await Promise.all([
      this.prisma.memberOrder.findMany({
        orderBy: { createdAt: "desc" },
        take: 1000,
        include: { user: { select: { profilePhotoUrl: true } } },
      }),
      this.prisma.menuItem.findMany({
        select: MENU_PUBLIC_SELECT,
        orderBy: [{ category: "asc" }, { name: "asc" }],
      }),
    ]);

    const menuCategoryById = new Map<string, "FOOD" | "DRINK">();
    const menuCategoryByName = new Map<string, "FOOD" | "DRINK">();
    for (const item of menuItems) {
      const cat = item.category === "DRINK" ? "DRINK" : "FOOD";
      menuCategoryById.set(item.id, cat);
      menuCategoryByName.set(item.name.toLowerCase(), cat);
    }

    // Compute live stage counts and active prep summary across all orders
    const now = new Date();
    const fallbackTodayStart = new Date(now);
    fallbackTodayStart.setUTCHours(0, 0, 0, 0);
    const todayStartMs =
      dateFromParam && !Number.isNaN(Date.parse(dateFromParam)) && dateParam === "today"
        ? Date.parse(dateFromParam)
        : fallbackTodayStart.getTime();

    let newCount = 0;
    let preparingCount = 0;
    let servedCount = 0;
    let completedCount = 0;
    let completedTodayCount = 0;
    let activeValue = 0;
    const prepMap = new Map<
      string,
      { itemName: string; category: "FOOD" | "DRINK"; quantity: number; orderCount: number }
    >();

    for (const order of allOrders) {
      if (order.status === "NEW") {
        newCount += 1;
        activeValue += order.total;
      } else if (order.status === "PREPARING") {
        preparingCount += 1;
        activeValue += order.total;
      } else if (order.status === "SERVED") {
        servedCount += 1;
        activeValue += order.total;
      } else if (order.status === "COMPLETED") {
        completedCount += 1;
        const doneAt = (order.completedAt ?? order.updatedAt).getTime();
        if (doneAt >= todayStartMs) completedTodayCount += 1;
      }

      if (order.status === "NEW" || order.status === "PREPARING") {
        const seenInOrder = new Set<string>();
        for (const item of parseOrderItems(order.items)) {
          const key = item.item_name.trim().toLowerCase();
          if (!key) continue;
          const category =
            (item.menu_item_id && menuCategoryById.get(item.menu_item_id)) ||
            menuCategoryByName.get(key) ||
            "FOOD";
          const current = prepMap.get(key) ?? {
            itemName: item.item_name.trim(),
            category,
            quantity: 0,
            orderCount: 0,
          };
          current.quantity += item.quantity;
          if (!seenInOrder.has(key)) {
            current.orderCount += 1;
            seenInOrder.add(key);
          }
          prepMap.set(key, current);
        }
      }
    }

    const prepSummary = [...prepMap.values()]
      .sort((a, b) => b.quantity - a.quantity)
      .slice(0, 16);

    // Filter rows
    const statusFilter = (statusParam ?? "").toUpperCase();
    const zoneFilter = (zoneParam ?? "ALL").toUpperCase();
    const categoryFilter = (categoryParam ?? "ALL").toUpperCase();
    const search = (searchParam ?? "").trim().toLowerCase();
    const cleanTicketSearch = search.replace(/^#/, "");

    let rangeStartMs: number | null = null;
    let rangeEndMs: number | null = null;
    if (dateFromParam && !Number.isNaN(Date.parse(dateFromParam))) {
      rangeStartMs = Date.parse(dateFromParam);
    }
    if (dateToParam && !Number.isNaN(Date.parse(dateToParam))) {
      rangeEndMs = Date.parse(dateToParam);
    }
    if (rangeStartMs === null && dateParam && dateParam !== "all") {
      const start = new Date(now);
      start.setUTCHours(0, 0, 0, 0);
      if (dateParam === "today") {
        rangeStartMs = start.getTime();
      } else if (dateParam === "yesterday") {
        const yEnd = start.getTime();
        start.setUTCDate(start.getUTCDate() - 1);
        rangeStartMs = start.getTime();
        rangeEndMs = yEnd;
      } else if (dateParam === "7d") {
        start.setUTCDate(start.getUTCDate() - 6);
        rangeStartMs = start.getTime();
      }
    }

    let filtered = allOrders.filter((order) => {
      if (statusFilter === "ACTIVE") {
        if (!ACTIVE_STATUSES.includes(order.status)) return false;
      } else if (ORDER_FLOW.includes(statusFilter as OrderStatus)) {
        if (order.status !== statusFilter) return false;
      }

      if (zoneFilter !== "ALL") {
        if (classifyZone(order.tableLabel) !== zoneFilter) return false;
      }

      if (categoryFilter === "FOOD" || categoryFilter === "DRINK") {
        const items = parseOrderItems(order.items);
        const matchesCat = items.some((item) => {
          const cat =
            (item.menu_item_id && menuCategoryById.get(item.menu_item_id)) ||
            menuCategoryByName.get(item.item_name.trim().toLowerCase()) ||
            "FOOD";
          return cat === categoryFilter;
        });
        if (!matchesCat) return false;
      }

      if (rangeStartMs !== null || rangeEndMs !== null) {
        const ts =
          order.status === "COMPLETED"
            ? (order.completedAt ?? order.updatedAt).getTime()
            : order.createdAt.getTime();
        if (rangeStartMs !== null && ts < rangeStartMs) return false;
        if (rangeEndMs !== null && ts >= rangeEndMs) return false;
      }

      if (search) {
        const items = parseOrderItems(order.items);
        const hitTicket =
          cleanTicketSearch !== "" &&
          String(order.ticketNumber).includes(cleanTicketSearch);
        const hitBasic =
          order.customerName.toLowerCase().includes(search) ||
          order.customerPhone.toLowerCase().includes(search) ||
          order.tableLabel.toLowerCase().includes(search) ||
          (order.seatLabel ?? "").toLowerCase().includes(search) ||
          (order.note ?? "").toLowerCase().includes(search);
        const hitItem = items.some((i) =>
          i.item_name.toLowerCase().includes(search)
        );
        if (!hitTicket && !hitBasic && !hitItem) return false;
      }

      return true;
    });

    // Sort: default FIFO for active stages, LIFO for completed or unfiltered legacy callers
    const defaultSortDir =
      statusFilter === "ACTIVE" ||
      statusFilter === "NEW" ||
      statusFilter === "PREPARING" ||
      statusFilter === "SERVED"
        ? "asc"
        : "desc";
    const sortBy = sortByParam || "createdAt";
    const sortDir =
      sortDirParam === "asc" || sortDirParam === "desc"
        ? sortDirParam
        : defaultSortDir;
    const factor = sortDir === "asc" ? 1 : -1;

    filtered = [...filtered].sort((a, b) => {
      switch (sortBy) {
        case "ticket":
          return (a.ticketNumber - b.ticketNumber) * factor;
        case "guest":
          return a.customerName.localeCompare(b.customerName) * factor;
        case "table":
          return a.tableLabel.localeCompare(b.tableLabel) * factor;
        case "total":
          return (a.total - b.total) * factor;
        case "status":
          return (
            (ORDER_FLOW.indexOf(a.status) - ORDER_FLOW.indexOf(b.status)) *
            factor
          );
        case "createdAt":
        default: {
          const aTime =
            statusFilter === "COMPLETED"
              ? (a.completedAt ?? a.updatedAt).getTime()
              : a.createdAt.getTime();
          const bTime =
            statusFilter === "COMPLETED"
              ? (b.completedAt ?? b.updatedAt).getTime()
              : b.createdAt.getTime();
          return (aTime - bTime) * factor;
        }
      }
    });

    const total = filtered.length;
    const usePagination = Boolean(pageParam || limitParam);
    const limit = usePagination
      ? Math.min(100, Math.max(1, Number(limitParam) || 25))
      : 500;
    const totalPages = Math.max(1, Math.ceil(total / limit));
    const page = usePagination
      ? Math.min(totalPages, Math.max(1, Number(pageParam) || 1))
      : 1;
    const sliced = usePagination
      ? filtered.slice((page - 1) * limit, page * limit)
      : filtered.slice(0, 500);

    return {
      orders: sliced.map((order) => this.serializeOrder(order)),
      menuItems: menuItems.map((item) => this.serializeMenu(item)),
      total,
      page,
      limit,
      counts: {
        active: newCount + preparingCount + servedCount,
        newCount,
        preparingCount,
        servedCount,
        completedCount,
        completedTodayCount,
        activeValue,
      },
      prepSummary,
    };
  }

  @Patch("orders/bulk-status")
  @Roles("KITCHEN_STAFF", "SUPER_ADMIN")
  async bulkUpdateOrderStatus(
    @Body() body: { ids?: string[]; status?: string },
    @Req() request: AuthRequest
  ) {
    const ids = Array.isArray(body.ids)
      ? [...new Set(body.ids.filter((id) => typeof id === "string" && id.trim()))]
      : [];
    const targetStatus = body.status as OrderStatus;
    const nextIndex = ORDER_FLOW.indexOf(targetStatus);
    if (!ids.length || ids.length > 100) {
      throw new BadRequestException("Select between 1 and 100 orders.");
    }
    if (nextIndex < 1) {
      throw new BadRequestException("Invalid target order status.");
    }
    const previousStatus = ORDER_FLOW[nextIndex - 1];
    const now = new Date();
    const changed = await this.prisma.memberOrder.updateMany({
      where: { id: { in: ids }, status: previousStatus },
      data: {
        status: targetStatus,
        updatedBy: request.user.id,
        ...statusTimestampPatch(targetStatus, now),
      },
    });
    if (!changed.count) {
      throw new ConflictException(
        `No selected orders were in ${previousStatus} status.`
      );
    }
    await this.cache.del("reception:bookings");
    this.realtime.publish("orders.updated");
    this.realtime.publish("booking.updated");
    return { success: true, updatedCount: changed.count };
  }

  @Patch("orders/:id")
  @Roles("KITCHEN_STAFF", "SUPER_ADMIN")
  async updateOrder(
    @Param("id") id: string,
    @Body() body: { status?: string },
    @Req() request: AuthRequest
  ) {
    const nextStatus = body.status as OrderStatus;
    const nextIndex = ORDER_FLOW.indexOf(nextStatus);
    if (nextIndex < 0) throw new BadRequestException("Invalid order status.");
    const order = await this.prisma.memberOrder.findUnique({ where: { id } });
    if (!order) throw new ConflictException("Order not found.");
    if (nextIndex !== ORDER_FLOW.indexOf(order.status) + 1) {
      throw new ConflictException("Order must move to the next status.");
    }
    const now = new Date();
    const changed = await this.prisma.memberOrder.updateMany({
      where: { id, status: order.status },
      data: {
        status: nextStatus,
        updatedBy: request.user.id,
        ...statusTimestampPatch(nextStatus, now),
      },
    });
    if (!changed.count) {
      throw new ConflictException("Order status changed. Refresh and try again.");
    }
    await this.cache.del("reception:bookings");
    this.realtime.publish("orders.updated");
    this.realtime.publish("booking.updated");
    return { success: true };
  }

  @Get("menu-items/:id/photo")
  @Roles(
    "PLAYER",
    "KITCHEN_STAFF",
    "SUPER_ADMIN",
    "ADMIN",
    "RECEPTIONIST",
    "MANAGER",
    "DEALER",
    "CHIP_RUNNER",
    "CASHIER"
  )
  async getMenuItemPhoto(@Param("id") id: string) {
    const item = await this.prisma.menuItem.findUnique({
      where: { id },
      select: { imageData: true, imageMimeType: true },
    });
    if (!item?.imageData) {
      throw new NotFoundException("Food photo not found.");
    }
    return new StreamableFile(Buffer.from(item.imageData), {
      type: item.imageMimeType || "image/jpeg",
      disposition: 'inline; filename="menu-item"',
    });
  }

  @Post("menu-items")
  @Roles("KITCHEN_STAFF", "SUPER_ADMIN")
  @UseInterceptors(
    FileInterceptor("photo", {
      storage: memoryStorage(),
      limits: { files: 1, fileSize: MAX_MENU_PHOTO_BYTES },
      fileFilter: (_request, file, callback) => {
        const allowed = ALLOWED_MENU_PHOTO_TYPES.includes(file.mimetype);
        callback(
          allowed
            ? null
            : new BadRequestException(
                "Upload a JPG, PNG, or WEBP food photo (max 5 MB)."
              ),
          allowed
        );
      },
    })
  )
  async createMenuItem(
    @Req() request: AuthRequest,
    @Body()
    body: {
      name?: string;
      description?: string;
      category?: "FOOD" | "DRINK";
      price?: number | string;
    },
    @UploadedFile() photo?: UploadedPhotoFile
  ) {
    const name = body.name?.trim() ?? "";
    const description = body.description?.trim() ?? "";
    const category = (body.category ?? "").toUpperCase();
    if (
      !name ||
      name.length > 100 ||
      description.length > 300 ||
      !["FOOD", "DRINK"].includes(category)
    ) {
      throw new BadRequestException(
        "Enter a valid item name and category (Food or Drink)."
      );
    }

    const created = await this.prisma.menuItem.create({
      data: {
        name,
        description,
        category: category as "FOOD" | "DRINK",
        price: 0,
        imageData: photo ? new Uint8Array(photo.buffer) : null,
        imageMimeType: photo ? photo.mimetype : null,
        createdBy: request.user.id,
      },
      select: MENU_PUBLIC_SELECT,
    });

    const item = photo
      ? await this.prisma.menuItem.update({
          where: { id: created.id },
          data: { imageUrl: `/api/menu-items/${created.id}/photo?v=${Date.now()}` },
          select: MENU_PUBLIC_SELECT,
        })
      : created;

    await this.cache.del(...MENU_CACHE_KEYS);
    this.realtime.publish("menu.updated");
    return { item: this.serializeMenu(item) };
  }

  @Patch("menu-items/:id/photo")
  @Roles("KITCHEN_STAFF", "SUPER_ADMIN")
  @UseInterceptors(
    FileInterceptor("photo", {
      storage: memoryStorage(),
      limits: { files: 1, fileSize: MAX_MENU_PHOTO_BYTES },
      fileFilter: (_request, file, callback) => {
        const allowed = ALLOWED_MENU_PHOTO_TYPES.includes(file.mimetype);
        callback(
          allowed
            ? null
            : new BadRequestException(
                "Upload a JPG, PNG, or WEBP food photo (max 5 MB)."
              ),
          allowed
        );
      },
    })
  )
  async updateMenuItemPhoto(
    @Param("id") id: string,
    @UploadedFile() photo?: UploadedPhotoFile
  ) {
    if (!photo) {
      throw new BadRequestException("Select a food photo to upload.");
    }
    const existing = await this.prisma.menuItem.findUnique({
      where: { id },
      select: { id: true },
    });
    if (!existing) throw new NotFoundException("Menu item not found.");

    const imageUrl = `/api/menu-items/${id}/photo?v=${Date.now()}`;
    const item = await this.prisma.menuItem.update({
      where: { id },
      data: {
        imageUrl,
        imageData: new Uint8Array(photo.buffer),
        imageMimeType: photo.mimetype,
      },
      select: MENU_PUBLIC_SELECT,
    });
    await this.cache.del(...MENU_CACHE_KEYS);
    this.realtime.publish("menu.updated");
    return { item: this.serializeMenu(item) };
  }

  @Patch("menu-items/:id")
  @Roles("KITCHEN_STAFF", "SUPER_ADMIN")
  async updateMenuItem(
    @Param("id") id: string,
    @Body() body: { isAvailable?: boolean }
  ) {
    if (typeof body.isAvailable !== "boolean") {
      throw new BadRequestException("Invalid menu update.");
    }
    const changed = await this.prisma.menuItem.updateMany({
      where: { id },
      data: { isAvailable: body.isAvailable },
    });
    if (!changed.count) throw new ConflictException("Menu item not found.");
    await this.cache.del(...MENU_CACHE_KEYS);
    this.realtime.publish("menu.updated");
    return { success: true };
  }

  private serializeMenu(item: {
    id: string;
    name: string;
    description: string;
    category: string;
    price: number;
    imageUrl: string | null;
    isAvailable: boolean;
    createdAt: Date;
  }) {
    return {
      id: item.id,
      name: item.name,
      description: item.description,
      category: item.category,
      price: 0,
      image_url: item.imageUrl ?? null,
      is_available: item.isAvailable,
      created_at: item.createdAt.toISOString(),
    };
  }

  private serializeOrder(order: OrderWithUser) {
    return {
      id: order.id,
      ticket_number: order.ticketNumber,
      user_id: order.userId,
      customer_name: order.customerName,
      customer_phone: order.customerPhone,
      customer_photo_url: order.user?.profilePhotoUrl ?? null,
      table_label: order.tableLabel,
      zone: classifyZone(order.tableLabel),
      seat_label: order.seatLabel,
      note: order.note,
      total: order.total,
      status: order.status,
      created_at: order.createdAt.toISOString(),
      preparing_at: order.preparingAt?.toISOString() ?? null,
      served_at: order.servedAt?.toISOString() ?? null,
      completed_at: order.completedAt?.toISOString() ?? null,
      items: order.items,
    };
  }
}
