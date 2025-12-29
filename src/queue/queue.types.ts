export type QueueProviderName = 'sqs' | 'rabbitmq' | 'sql' | 'memory';
export type QueueProviderId = QueueProviderName | 'multi';

export interface QueuePublishOptions {
  attributes?: Record<string, string>;
  correlationId?: string;
}

export interface QueueSubscribeOptions {
  batchSize?: number;
  pollingIntervalMs?: number;
  waitTimeSeconds?: number;
  visibilityTimeoutSeconds?: number;
}

export interface QueueMessage<T = unknown> {
  id: string;
  payload: T;
  provider: string;
  queue: string;
  attributes?: Record<string, string>;
  raw?: unknown;
  correlationId?: string;
  timestamp: number;
}

export type QueueMessageHandler<T = unknown> = (
  message: QueueMessage<T>,
) => Promise<void> | void;

export interface QueueSubscription {
  close(): Promise<void> | void;
}

export interface QueueProviderPublishOptions {
  correlationId?: string;
  attributes?: Record<string, string>;
}

export interface QueueProviderSubscribeOptions {
  batchSize?: number;
  pollingIntervalMs?: number;
  waitTimeSeconds?: number;
  visibilityTimeoutSeconds?: number;
}

export interface QueueProvider {
  readonly name: QueueProviderId;
  getProviderNames?(): QueueProviderName[];
  publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueueProviderPublishOptions,
  ): Promise<void>;
  subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    options?: QueueProviderSubscribeOptions,
  ): Promise<QueueSubscription>;
  close(): Promise<void>;
}

export interface QueueEnvelope<T = unknown> {
  payload: T;
  timestamp: number;
  correlationId?: string;
}
