import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import { Pool } from 'pg';
import {
  QueueEnvelope,
  QueueMessage,
  QueueMessageHandler,
  QueueProvider,
  QueueProviderPublishOptions,
  QueueProviderSubscribeOptions,
  QueueSubscription,
} from '../queue.types';

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface SqlQueueProviderOptions {
  connectionString: string;
  tableName: string;
  pollingIntervalMs: number;
  visibilityTimeoutSeconds: number;
  maxBatchSize: number;
}

interface SqlQueueRow {
  id: string;
  payload: unknown;
  attributes: unknown;
  created_at: Date | string | number | null;
}

export class SqlQueueProvider implements QueueProvider {
  public readonly name = 'sql' as const;
  private readonly logger = new Logger(SqlQueueProvider.name);
  private readonly pool: Pool;
  private readonly tableName: string;
  private readonly indexName: string;
  private readonly subscriptions = new Set<AbortController>();
  private initPromise?: Promise<void>;

  constructor(private readonly options: SqlQueueProviderOptions) {
    this.tableName = SqlQueueProvider.normalizeTableName(options.tableName);
    this.indexName = `${this.tableName.replace(/\./g, '_')}_visible_idx`;
    this.pool = new Pool({
      connectionString: options.connectionString,
    });
    this.pool.on('error', (error) =>
      this.logger.error(`SQL pool error: ${(error as Error).message}`),
    );
  }

  async publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueueProviderPublishOptions,
  ): Promise<void> {
    await this.ensureSchema();
    const envelope: QueueEnvelope<T> = {
      payload,
      timestamp: Date.now(),
      correlationId: options?.correlationId,
    };
    const attributes = options?.attributes ? JSON.stringify(options.attributes) : null;
    await this.pool.query(
      `INSERT INTO ${this.tableName}
        (id, queue_name, payload, attributes, visible_at, created_at, attempts)
       VALUES
        ($1, $2, $3::jsonb, $4::jsonb, NOW(), NOW(), 0)`,
      [randomUUID(), queueName, JSON.stringify(envelope), attributes],
    );
  }

  async subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    options?: QueueProviderSubscribeOptions,
  ): Promise<QueueSubscription> {
    await this.ensureSchema();
    const controller = new AbortController();
    this.subscriptions.add(controller);
    const subscribeOptions = this.resolveSubscribeOptions(options);

    this.pollMessages(queueName, handler, subscribeOptions, controller).catch((error) =>
      this.logger.error(`SQL subscribe loop crashed: ${(error as Error).message}`),
    );

    return {
      close: async () => {
        controller.abort();
        this.subscriptions.delete(controller);
      },
    };
  }

  async close(): Promise<void> {
    for (const controller of this.subscriptions) {
      controller.abort();
    }
    this.subscriptions.clear();
    await this.pool.end();
  }

  private resolveSubscribeOptions(options?: QueueProviderSubscribeOptions) {
    return {
      pollingIntervalMs: options?.pollingIntervalMs ?? this.options.pollingIntervalMs,
      visibilityTimeoutSeconds:
        options?.visibilityTimeoutSeconds ?? this.options.visibilityTimeoutSeconds,
      batchSize: this.resolveBatchSize(options?.batchSize),
    };
  }

  private async pollMessages<T>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    options: {
      pollingIntervalMs: number;
      visibilityTimeoutSeconds: number;
      batchSize: number;
    },
    controller: AbortController,
  ): Promise<void> {
    while (!controller.signal.aborted) {
      try {
        const rows = await this.claimMessages(
          queueName,
          options.batchSize,
          options.visibilityTimeoutSeconds,
        );
        if (!rows.length) {
          await delay(options.pollingIntervalMs);
          continue;
        }

        await this.processRows(queueName, rows, handler);
      } catch (error) {
        if (!controller.signal.aborted) {
          this.logger.error(
            `SQL polling failed for ${queueName}: ${(error as Error).message}`,
          );
          await delay(1000);
        }
      }
    }
  }

  private async processRows<T>(
    queueName: string,
    rows: SqlQueueRow[],
    handler: QueueMessageHandler<T>,
  ): Promise<void> {
    for (const row of rows) {
      const message = this.toQueueMessage<T>(queueName, row);
      try {
        await handler(message);
        await this.deleteMessage(row.id);
      } catch (error) {
        this.logger.error(
          `SQL handler failed for ${queueName}: ${(error as Error).message}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }

  private async ensureSchema(): Promise<void> {
    if (!this.initPromise) {
      this.initPromise = this.initializeSchema().catch((error) => {
        this.initPromise = undefined;
        throw error;
      });
    }
    await this.initPromise;
  }

  private async initializeSchema(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        `CREATE TABLE IF NOT EXISTS ${this.tableName} (
          id text PRIMARY KEY,
          queue_name text NOT NULL,
          payload jsonb NOT NULL,
          attributes jsonb,
          visible_at timestamptz NOT NULL,
          created_at timestamptz NOT NULL DEFAULT NOW(),
          attempts integer NOT NULL DEFAULT 0
        )`,
      );
      await client.query(
        `CREATE INDEX IF NOT EXISTS ${this.indexName}
         ON ${this.tableName} (queue_name, visible_at)`,
      );
    } finally {
      client.release();
    }
  }

  private async claimMessages(
    queueName: string,
    batchSize: number,
    visibilityTimeoutSeconds: number,
  ): Promise<SqlQueueRow[]> {
    const client = await this.pool.connect();
    try {
      await client.query('BEGIN');
      const result = await client.query<SqlQueueRow>(
        `SELECT id, payload, attributes, created_at
         FROM ${this.tableName}
         WHERE queue_name = $1 AND visible_at <= NOW()
         ORDER BY created_at
         LIMIT $2
         FOR UPDATE SKIP LOCKED`,
        [queueName, batchSize],
      );

      if (result.rows.length > 0) {
        const ids = result.rows.map((row) => row.id);
        await client.query(
          `UPDATE ${this.tableName}
           SET visible_at = NOW() + ($2 * INTERVAL '1 second'),
               attempts = attempts + 1
           WHERE id = ANY($1::text[])`,
          [ids, Math.max(0, visibilityTimeoutSeconds)],
        );
      }

      await client.query('COMMIT');
      return result.rows;
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }
  }

  private async deleteMessage(id: string): Promise<void> {
    await this.pool.query(`DELETE FROM ${this.tableName} WHERE id = $1`, [id]);
  }

  private resolveBatchSize(requested?: number): number {
    const fallback = this.options.maxBatchSize;
    if (!requested || requested <= 0) {
      return fallback;
    }
    return Math.min(requested, fallback);
  }

  private toQueueMessage<T>(queueName: string, row: SqlQueueRow): QueueMessage<T> {
    const envelope = this.parseEnvelope<T>(row.payload);
    const timestamp = envelope?.timestamp ?? this.toTimestamp(row.created_at);
    return {
      id: row.id,
      payload: envelope?.payload ?? (row.payload as T),
      provider: this.name,
      queue: queueName,
      attributes: this.parseAttributes(row.attributes),
      raw: row,
      correlationId: envelope?.correlationId,
      timestamp: typeof timestamp === 'number' ? timestamp : Date.now(),
    };
  }

  private parseEnvelope<T>(value: unknown): QueueEnvelope<T> | undefined {
    const parsed = this.parseJson(value);
    if (parsed && typeof parsed === 'object' && 'payload' in parsed) {
      return parsed as QueueEnvelope<T>;
    }
    return undefined;
  }

  private parseAttributes(value: unknown): Record<string, string> | undefined {
    const parsed = this.parseJson(value);
    if (!parsed || typeof parsed !== 'object') {
      return undefined;
    }

    const result: Record<string, string> = {};
    for (const [key, entry] of Object.entries(parsed as Record<string, unknown>)) {
      if (typeof entry === 'string') {
        result[key] = entry;
      } else {
        result[key] = JSON.stringify(entry);
      }
    }

    return Object.keys(result).length ? result : undefined;
  }

  private parseJson(value: unknown): unknown {
    if (!value) {
      return undefined;
    }
    if (typeof value === 'string') {
      try {
        return JSON.parse(value);
      } catch {
        return undefined;
      }
    }
    return value;
  }

  private toTimestamp(value: Date | string | number | null): number {
    if (typeof value === 'number') {
      return value;
    }
    if (value instanceof Date) {
      return value.getTime();
    }
    if (typeof value === 'string') {
      const parsed = new Date(value);
      return Number.isNaN(parsed.getTime()) ? Date.now() : parsed.getTime();
    }
    return Date.now();
  }

  private static normalizeTableName(tableName: string): string {
    const trimmed = tableName.trim();
    if (!trimmed) {
      return 'queue_messages';
    }
    if (!/^[a-zA-Z0-9_.]+$/.test(trimmed)) {
      throw new Error(
        'SQL_TABLE_NAME must contain only letters, numbers, underscores, and dots.',
      );
    }
    return trimmed;
  }
}
