import { registerAs } from '@nestjs/config';
import { QueueProviderName } from '../queue/queue.types';

export interface QueueConfig {
  providers: QueueProviderName[];
  sqs?: {
    region: string;
    endpoint?: string;
    credentials: {
      accessKeyId: string;
      secretAccessKey: string;
    };
    waitTimeSeconds: number;
    visibilityTimeoutSeconds: number;
  };
  rabbitmq?: {
    uri: string;
    prefetch: number;
    heartbeat: number;
  };
  sql?: {
    connectionString: string;
    tableName: string;
    pollingIntervalMs: number;
    visibilityTimeoutSeconds: number;
    maxBatchSize: number;
  };
}

const normalizeProviders = (
  rawValue?: string,
  fallback?: string,
): QueueProviderName[] => {
  const allowed: QueueProviderName[] = ['sqs', 'rabbitmq', 'sql', 'memory'];
  const source = (rawValue ?? fallback ?? '').trim().toLowerCase();
  if (!source) {
    throw new Error('QUEUE_PROVIDER must be set to a supported provider.');
  }

  const providers = source
    .split(',')
    .map((entry) => entry.trim())
    .filter(Boolean);

  const uniqueProviders: QueueProviderName[] = [];
  for (const provider of providers) {
    const normalized = provider as QueueProviderName;
    if (!allowed.includes(normalized)) {
      throw new Error(`QUEUE_PROVIDER must be one of: ${allowed.join(', ')}`);
    }
    if (!uniqueProviders.includes(normalized)) {
      uniqueProviders.push(normalized);
    }
  }

  if (uniqueProviders.length === 0) {
    throw new Error('QUEUE_PROVIDER must be set to a supported provider.');
  }

  return uniqueProviders;
};

const toNumber = (value: string | undefined, fallback: number): number => {
  const parsed = Number(value ?? fallback);
  return Number.isFinite(parsed) ? parsed : fallback;
};

export default registerAs('queue', (): QueueConfig => {
  const providers = normalizeProviders(process.env.QUEUE_PROVIDER, 'sqs');
  const config: QueueConfig = {
    providers,
  };

  if (providers.includes('sqs')) {
    config.sqs = {
      region: process.env.SQS_REGION ?? 'us-east-1',
      endpoint: process.env.SQS_ENDPOINT,
      credentials: {
        accessKeyId: process.env.SQS_ACCESS_KEY_ID ?? 'test',
        secretAccessKey: process.env.SQS_SECRET_ACCESS_KEY ?? 'test',
      },
      waitTimeSeconds: toNumber(process.env.SQS_WAIT_TIME_SECONDS, 10),
      visibilityTimeoutSeconds: toNumber(process.env.SQS_VISIBILITY_TIMEOUT_SECONDS, 30),
    };
  }

  if (providers.includes('rabbitmq')) {
    config.rabbitmq = {
      uri: process.env.RABBITMQ_URI ?? 'amqp://guest:guest@localhost:5672',
      prefetch: toNumber(process.env.RABBITMQ_PREFETCH, 1),
      heartbeat: toNumber(process.env.RABBITMQ_HEARTBEAT, 30),
    };
  }

  if (providers.includes('sql')) {
    config.sql = {
      connectionString:
        process.env.SQL_CONNECTION_STRING ??
        process.env.DATABASE_URL ??
        'postgres://postgres:postgres@localhost:5432/queue',
      tableName: process.env.SQL_TABLE_NAME ?? 'queue_messages',
      pollingIntervalMs: toNumber(process.env.SQL_POLL_INTERVAL_MS, 500),
      visibilityTimeoutSeconds: toNumber(process.env.SQL_VISIBILITY_TIMEOUT_SECONDS, 30),
      maxBatchSize: toNumber(process.env.SQL_MAX_BATCH_SIZE, 10),
    };
  }

  return config;
});
