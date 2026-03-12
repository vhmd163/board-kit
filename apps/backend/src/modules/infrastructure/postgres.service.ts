import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Pool } from 'pg';
import type { Room } from '@board-kit/shared';

@Injectable()
export class PostgresService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(PostgresService.name);
  private pool?: Pool;

  async onModuleInit(): Promise<void> {
    const databaseUrl = process.env.DATABASE_URL;
    if (!databaseUrl) {
      this.logger.warn('DATABASE_URL is not set. Metadata persistence is disabled.');
      return;
    }

    this.pool = new Pool({
      connectionString: databaseUrl
    });

    try {
      await this.pool.query('SELECT 1');
      this.logger.log('Connected to PostgreSQL.');
      await this.ensureSchema();
    } catch (error) {
      this.logger.warn(`Cannot connect to PostgreSQL: ${(error as Error).message}`);
      await this.pool.end();
      this.pool = undefined;
    }
  }

  async onModuleDestroy(): Promise<void> {
    if (this.pool) {
      await this.pool.end();
    }
  }

  async saveRoomMetadata(room: Room): Promise<void> {
    if (!this.pool) {
      return;
    }

    await this.pool.query(
      `
      INSERT INTO rooms (id, game_type, status, host_id, max_players, config, created_at)
      VALUES ($1, $2, $3, $4, $5, $6::jsonb, $7)
      ON CONFLICT (id)
      DO UPDATE SET status = EXCLUDED.status,
                    config = EXCLUDED.config,
                    max_players = EXCLUDED.max_players
      `,
      [room.id, room.gameType, room.status, room.hostId, room.maxPlayers, JSON.stringify(room.config), room.createdAt]
    );
  }

  async saveMatchHistory(input: {
    roomId: string;
    gameType: string;
    winnerId?: string;
    finalState: unknown;
  }): Promise<void> {
    if (!this.pool) {
      return;
    }

    await this.pool.query(
      `
      INSERT INTO matches (room_id, game_type, winner_id, final_state)
      VALUES ($1, $2, $3, $4::jsonb)
      `,
      [input.roomId, input.gameType, input.winnerId ?? null, JSON.stringify(input.finalState)]
    );
  }

  private async ensureSchema(): Promise<void> {
    if (!this.pool) {
      return;
    }

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS rooms (
        id text PRIMARY KEY,
        game_type text NOT NULL,
        status text NOT NULL,
        host_id text NOT NULL,
        max_players integer NOT NULL,
        config jsonb NOT NULL,
        created_at timestamptz NOT NULL
      );
    `);

    await this.pool.query(`
      CREATE TABLE IF NOT EXISTS matches (
        id bigserial PRIMARY KEY,
        room_id text NOT NULL,
        game_type text NOT NULL,
        winner_id text,
        final_state jsonb NOT NULL,
        created_at timestamptz NOT NULL DEFAULT now()
      );
    `);
  }
}
