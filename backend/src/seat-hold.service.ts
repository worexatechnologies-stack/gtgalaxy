import { Injectable, OnModuleDestroy, OnModuleInit } from "@nestjs/common";
import { CacheService } from "./cache.service";
import { RealtimeService } from "./realtime.service";

export type SeatHoldRecord = {
  chairId: string;
  userId: string;
  expiresAtMs: number;
};

const HOLD_KEY_PREFIX = "seat-hold:";
const DEFAULT_HOLD_TTL_SECONDS = 300; // 5 minutes

@Injectable()
export class SeatHoldService implements OnModuleInit, OnModuleDestroy {
  private readonly localHolds = new Map<string, SeatHoldRecord>();
  private cleanupTimer?: ReturnType<typeof setInterval>;

  constructor(
    private readonly cache: CacheService,
    private readonly realtime: RealtimeService
  ) {}

  getTtlSeconds(): number {
    const raw = Number.parseInt(process.env.SEAT_HOLD_TTL_SECONDS ?? "", 10);
    if (Number.isFinite(raw) && raw >= 30 && raw <= 1800) {
      return raw;
    }
    return DEFAULT_HOLD_TTL_SECONDS;
  }

  onModuleInit() {
    this.cleanupTimer = setInterval(() => {
      const removed = this.sweepExpiredLocal();
      if (removed > 0) {
        this.realtime.publish("seat.updated");
      }
    }, 15_000);
    this.cleanupTimer.unref?.();
  }

  onModuleDestroy() {
    if (this.cleanupTimer) {
      clearInterval(this.cleanupTimer);
      this.cleanupTimer = undefined;
    }
  }

  private sweepExpiredLocal(): number {
    const now = Date.now();
    let removed = 0;
    for (const [chairId, hold] of this.localHolds.entries()) {
      if (hold.expiresAtMs <= now) {
        this.localHolds.delete(chairId);
        removed += 1;
      }
    }
    return removed;
  }

  async getActiveHolds(chairIds?: string[]): Promise<Map<string, SeatHoldRecord>> {
    this.sweepExpiredLocal();
    const now = Date.now();
    const result = new Map<string, SeatHoldRecord>();

    if (chairIds && chairIds.length > 0 && this.cache.isReady()) {
      const redisEntries = await Promise.all(
        chairIds.map(async (chairId) => {
          const rec = await this.cache.get<SeatHoldRecord>(
            `${HOLD_KEY_PREFIX}${chairId}`
          );
          return [chairId, rec] as const;
        })
      );
      for (const [chairId, rec] of redisEntries) {
        if (rec && rec.expiresAtMs > now) {
          result.set(chairId, rec);
          this.localHolds.set(chairId, rec);
        } else if (rec && rec.expiresAtMs <= now) {
          await this.cache.del(`${HOLD_KEY_PREFIX}${chairId}`);
          this.localHolds.delete(chairId);
        }
      }
      // Include local fallback entries that aren't in Redis yet
      for (const chairId of chairIds) {
        if (!result.has(chairId)) {
          const local = this.localHolds.get(chairId);
          if (local && local.expiresAtMs > now) {
            result.set(chairId, local);
          }
        }
      }
      return result;
    }

    for (const [chairId, rec] of this.localHolds.entries()) {
      if (rec.expiresAtMs > now && (!chairIds || chairIds.includes(chairId))) {
        result.set(chairId, rec);
      }
    }
    return result;
  }

  async setUserHolds(
    userId: string,
    chairIds: string[]
  ): Promise<{ expiresAt: string; holds: Array<{ chairId: string; expiresAt: string }> }> {
    this.sweepExpiredLocal();
    const ttlSeconds = this.getTtlSeconds();
    const expiresAtMs = Date.now() + ttlSeconds * 1000;
    const expiresAt = new Date(expiresAtMs).toISOString();
    const desired = new Set(chairIds);

    // Release any holds previously owned by this user that are no longer selected
    const toRelease: string[] = [];
    for (const [chairId, rec] of this.localHolds.entries()) {
      if (rec.userId === userId && !desired.has(chairId)) {
        toRelease.push(chairId);
      }
    }
    if (toRelease.length > 0) {
      await Promise.all(toRelease.map((id) => this.releaseHold(id, userId)));
    }

    const holds: Array<{ chairId: string; expiresAt: string }> = [];
    for (const chairId of desired) {
      const record: SeatHoldRecord = { chairId, userId, expiresAtMs };
      this.localHolds.set(chairId, record);
      await this.cache.set(`${HOLD_KEY_PREFIX}${chairId}`, record, ttlSeconds);
      holds.push({ chairId, expiresAt });
    }

    return { expiresAt, holds };
  }

  async releaseHold(chairId: string, userId?: string): Promise<boolean> {
    const existing =
      this.localHolds.get(chairId) ??
      (await this.cache.get<SeatHoldRecord>(`${HOLD_KEY_PREFIX}${chairId}`));
    if (!existing) return false;
    if (userId && existing.userId !== userId) return false;

    this.localHolds.delete(chairId);
    await this.cache.del(`${HOLD_KEY_PREFIX}${chairId}`);
    return true;
  }

  async releaseAllForUser(userId: string): Promise<string[]> {
    this.sweepExpiredLocal();
    const released: string[] = [];
    for (const [chairId, rec] of this.localHolds.entries()) {
      if (rec.userId === userId) {
        this.localHolds.delete(chairId);
        await this.cache.del(`${HOLD_KEY_PREFIX}${chairId}`);
        released.push(chairId);
      }
    }
    return released;
  }

  async releaseChairs(chairIds: string[]): Promise<void> {
    for (const chairId of chairIds) {
      this.localHolds.delete(chairId);
    }
    if (chairIds.length > 0) {
      await this.cache.del(...chairIds.map((id) => `${HOLD_KEY_PREFIX}${id}`));
    }
  }
}
