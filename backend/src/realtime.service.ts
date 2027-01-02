import { Injectable, OnModuleDestroy } from "@nestjs/common";
import type { Server as HttpServer } from "node:http";
import { JwtService } from "@nestjs/jwt";
import { WebSocket, WebSocketServer } from "ws";
import { PrismaService } from "./prisma.service";

type RealtimeMessage = { type: string; at: string };
type TrackedSocket = WebSocket & { isAlive?: boolean };
type SocketIdentity = { userId: string; role: string };

const PLAYER_ALLOWED_EVENTS = new Set([
  "seat.updated",
  "booking.updated",
  "checkin.updated",
  "menu.updated",
  "orders.updated",
  "tokens.updated",
  "chip-requests.updated",
  "chip-custody.updated",
  "cashier.updated",
  "accounting.updated",
  "member.kyc.updated",
  "profile.photo.updated",
  "branding.updated",
  "notifications.updated",
  "club.tables.updated",
  "waitlist.updated",
]);

const LEADERBOARD_ALLOWED_EVENTS = new Set([
  "attendance.updated",
  "checkin.updated",
  "booking.updated",
  "branding.updated",
  "notifications.updated",
  "seat.updated",
  "club.tables.updated",
]);

function isAllowedWsOrigin(
  origin: string | undefined,
  hostHeader: string | undefined,
  forwardedHostHeader: string | string[] | undefined
): boolean {
  if (!origin) return true;
  let parsed: URL;
  try {
    parsed = new URL(origin);
  } catch {
    return false;
  }
  const originHost = parsed.host.toLowerCase();
  const reqHost = String(hostHeader ?? "").trim().toLowerCase();
  const forwardedHost = String(
    Array.isArray(forwardedHostHeader)
      ? forwardedHostHeader[0]
      : forwardedHostHeader ?? ""
  )
    .split(",")[0]
    .trim()
    .toLowerCase();
  if (originHost && (originHost === reqHost || originHost === forwardedHost)) {
    return true;
  }
  if (
    parsed.protocol === "https:" &&
    parsed.hostname.toLowerCase().endsWith(".trycloudflare.com")
  ) {
    return true;
  }
  const configured = [
    ...(process.env.FRONTEND_URL || "").split(","),
    ...(process.env.PUBLIC_QR_BASE_URL || "").split(","),
  ]
    .map((entry) => entry.trim())
    .filter(Boolean);
  for (const entry of configured) {
    try {
      if (new URL(entry).origin === parsed.origin) return true;
    } catch {
      // Ignore malformed origin entry
    }
  }
  return false;
}

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private server?: WebSocketServer;
  private heartbeatTimer?: ReturnType<typeof setInterval>;
  private readonly socketMeta = new WeakMap<WebSocket, SocketIdentity>();

  constructor(
    private readonly jwt: JwtService,
    private readonly prisma: PrismaService
  ) {}

  attach(httpServer: HttpServer) {
    if (this.server) return;
    this.server = new WebSocketServer({ server: httpServer, path: "/api/events" });
    this.server.on("connection", async (rawSocket, request) => {
      const socket = rawSocket as TrackedSocket;
      socket.isAlive = true;
      socket.on("pong", () => {
        socket.isAlive = true;
      });
      socket.on("error", () => {
        socket.terminate();
      });

      if (
        !isAllowedWsOrigin(
          request.headers.origin,
          request.headers.host,
          request.headers["x-forwarded-host"]
        )
      ) {
        return socket.close(1008, "Origin not allowed");
      }

      const authHeader = request.headers.authorization;
      const headerMatch = authHeader ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
      const cookieToken = request.headers.cookie
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith("poker_club_session="))
        ?.slice("poker_club_session=".length);
      const token = headerMatch?.[1]?.trim() || cookieToken;
      if (!token) return socket.close(1008, "Sign in required");
      try {
        const claims = await this.jwt.verifyAsync<{ sub: string }>(
          decodeURIComponent(token)
        );
        const user = await this.prisma.user.findUnique({
          where: { id: claims.sub },
          select: { id: true, role: true },
        });
        if (!user) return socket.close(1008, "Session expired");
        this.socketMeta.set(socket, { userId: user.id, role: user.role });
      } catch {
        return socket.close(1008, "Session expired");
      }
      if (socket.readyState === WebSocket.OPEN) {
        socket.send(
          JSON.stringify({
            type: "connected",
            at: new Date().toISOString(),
          } satisfies RealtimeMessage)
        );
      }
    });

    this.heartbeatTimer = setInterval(() => {
      if (!this.server) return;
      for (const rawSocket of this.server.clients) {
        const socket = rawSocket as TrackedSocket;
        if (socket.isAlive === false) {
          socket.terminate();
          continue;
        }
        socket.isAlive = false;
        if (socket.readyState === WebSocket.OPEN) {
          socket.ping();
        }
      }
    }, 25_000);
  }

  publish(type: string) {
    if (!this.server) return;
    const message = JSON.stringify({
      type,
      at: new Date().toISOString(),
    } satisfies RealtimeMessage);
    for (const socket of this.server.clients) {
      if (socket.readyState !== WebSocket.OPEN) continue;
      const meta = this.socketMeta.get(socket);
      if (!meta) continue;
      if (meta.role === "PLAYER" && !PLAYER_ALLOWED_EVENTS.has(type)) continue;
      if (meta.role === "LEADERBOARD" && !LEADERBOARD_ALLOWED_EVENTS.has(type)) continue;
      try {
        socket.send(message);
      } catch {
        socket.terminate();
      }
    }
  }

  async onModuleDestroy() {
    await this.close();
  }

  async close() {
    if (this.heartbeatTimer) {
      clearInterval(this.heartbeatTimer);
      this.heartbeatTimer = undefined;
    }
    if (!this.server) return;
    for (const socket of this.server.clients) {
      socket.terminate();
    }
    await new Promise<void>((resolve, reject) =>
      this.server!.close((error) => (error ? reject(error) : resolve()))
    );
    this.server = undefined;
  }
}
