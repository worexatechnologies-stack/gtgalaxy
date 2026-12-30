import { Injectable, OnModuleDestroy } from "@nestjs/common";
import type { Server as HttpServer } from "node:http";
import { JwtService } from "@nestjs/jwt";
import { WebSocket, WebSocketServer } from "ws";
import { PrismaService } from "./prisma.service";

type RealtimeMessage = { type: string; at: string };
type TrackedSocket = WebSocket & { isAlive?: boolean };

@Injectable()
export class RealtimeService implements OnModuleDestroy {
  private server?: WebSocketServer;
  private heartbeatTimer?: ReturnType<typeof setInterval>;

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

      const authHeader = request.headers.authorization;
      const headerMatch = authHeader ? /^Bearer\s+(.+)$/i.exec(authHeader.trim()) : null;
      let queryToken: string | undefined;
      if (request.url) {
        try {
          const parsed = new URL(request.url, "http://localhost");
          queryToken = parsed.searchParams.get("token")?.trim() || undefined;
        } catch {
          queryToken = undefined;
        }
      }
      const cookieToken = request.headers.cookie
        ?.split(";")
        .map((part) => part.trim())
        .find((part) => part.startsWith("poker_club_session="))
        ?.slice("poker_club_session=".length);
      const token = headerMatch?.[1]?.trim() || queryToken || cookieToken;
      if (!token) return socket.close(1008, "Sign in required");
      try {
        const claims = await this.jwt.verifyAsync<{ sub: string }>(
          decodeURIComponent(token)
        );
        const user = await this.prisma.user.findUnique({
          where: { id: claims.sub },
          select: { id: true },
        });
        if (!user) return socket.close(1008, "Session expired");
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
      if (socket.readyState === WebSocket.OPEN) {
        try {
          socket.send(message);
        } catch {
          socket.terminate();
        }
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
