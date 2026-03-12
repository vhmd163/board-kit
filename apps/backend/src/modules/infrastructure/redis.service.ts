import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import Redis from 'ioredis';

@Injectable()
export class RedisService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(RedisService.name);
  private client?: Redis;

  async onModuleInit(): Promise<void> {
    const redisUrl = process.env.REDIS_URL;
    if (!redisUrl) {
      this.logger.warn('REDIS_URL is not set. Runtime cache will stay in memory only.');
      return;
    }

    this.client = new Redis(redisUrl, {
      lazyConnect: true,
      maxRetriesPerRequest: 1
    });

    try {
      await this.client.connect();
      this.logger.log('Connected to Redis.');
    } catch (error) {
      this.logger.warn(`Cannot connect to Redis: ${(error as Error).message}`);
      this.client.disconnect();
      this.client = undefined;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.client) {
      await this.client.quit();
    }
  }

  async setJson(key: string, value: unknown, ttlSeconds = 3600): Promise<void> {
    if (!this.client) {
      return;
    }

    await this.client.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  }

  async getJson<TValue>(key: string): Promise<TValue | null> {
    if (!this.client) {
      return null;
    }

    const raw = await this.client.get(key);
    if (!raw) {
      return null;
    }

    return JSON.parse(raw) as TValue;
  }
}
