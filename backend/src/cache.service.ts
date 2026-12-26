import { Injectable, OnModuleDestroy } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import Redis from "ioredis";

@Injectable()
export class CacheService implements OnModuleDestroy {
  private client?: Redis;
  private available = false;

  constructor() {
    const url = process.env.REDIS_URL?.trim();
    if (!url) return;
    try {
      this.client = new Redis(url, {
        lazyConnect: true,
        maxRetriesPerRequest: 1,
        enableReadyCheck: true,
        retryStrategy: (times) => Math.min(times * 500, 5000),
      });
      this.client.on("ready", () => {
        this.available = true;
      });
      this.client.on("error", () => {
        this.available = false;
      });
      void this.client.connect().catch(() => {
        this.available = false;
      });
    } catch {
      this.available = false;
    }
  }

  isReady() {
    return Boolean(this.client && this.available);
  }

  async get<T>(key: string): Promise<T | null> {
    if (!this.client || !this.available) return null;
    try {
      const raw = await this.client.get(key);
      if (!raw) return null;
      return JSON.parse(raw) as T;
    } catch {
      return null;
    }
  }

  async set(key: string, value: unknown, ttlSeconds = 30): Promise<void> {
    if (!this.client || !this.available) return;
    try {
      await this.client.set(key, JSON.stringify(value), "EX", ttlSeconds);
    } catch {
      // Graceful fallback to primary DB
    }
  }

  async del(...keys: string[]): Promise<void> {
    if (!this.client || !this.available || keys.length === 0) return;
    try {
      await this.client.del(...keys);
    } catch {
      // Graceful fallback
    }
  }

  async acquireLocks(keys: string[], ttlMs = 8000): Promise<string | null> {
    if (!this.client || !this.available) {
      return "fallback-db-lock";
    }
    const token = randomUUID();
    const acquired: string[] = [];
    try {
      for (const key of keys) {
        const result = await this.client.set(key, token, "PX", ttlMs, "NX");
        if (result !== "OK") {
          await this.releaseLocks(acquired, token);
          return null;
        }
        acquired.push(key);
      }
      return token;
    } catch {
      await this.releaseLocks(acquired, token);
      return "fallback-db-lock";
    }
  }

  async releaseLocks(keys: string[], token: string): Promise<void> {
    if (!this.client || !this.available || token === "fallback-db-lock" || keys.length === 0) {
      return;
    }
    const script =
      "if redis.call('get', KEYS[1]) == ARGV[1] then return redis.call('del', KEYS[1]) else return 0 end";
    try {
      await Promise.all(keys.map((key) => this.client!.eval(script, 1, key, token)));
    } catch {
      // Ignore lock release failure (TTL expires automatically)
    }
  }

  async onModuleDestroy() {
    if (this.client) {
      await this.client.quit().catch(() => undefined);
    }
  }
}
