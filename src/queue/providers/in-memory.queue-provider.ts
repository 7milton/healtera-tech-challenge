import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  QueueMessage,
  QueueMessageHandler,
  QueueProvider,
  QueueProviderName,
  QueueProviderPublishOptions,
  QueueProviderSubscribeOptions,
  QueueSubscription,
} from '../queue.types';

export class InMemoryQueueProvider implements QueueProvider {
  public readonly name: QueueProviderName;
  private readonly queues = new Map<string, QueueMessage[]>();
  private readonly handlers = new Map<string, Set<QueueMessageHandler>>();
  private readonly logger = new Logger(InMemoryQueueProvider.name);

  constructor(name: QueueProviderName = 'memory') {
    this.name = name;
  }

  async publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueueProviderPublishOptions,
  ): Promise<void> {
    this.ensureQueue(queueName);
    const message: QueueMessage<T> = {
      id: randomUUID(),
      payload,
      provider: this.name,
      queue: queueName,
      attributes: options?.attributes,
      correlationId: options?.correlationId,
      timestamp: Date.now(),
    };

    this.queues.get(queueName)?.push(message);
    const handlers = this.handlers.get(queueName);
    if (!handlers || handlers.size === 0) {
      return;
    }

    for (const handler of handlers) {
      try {
        await handler(message);
      } catch (error) {
        this.logger.error(
          `In-memory handler failed for ${queueName}`,
          error instanceof Error ? error.stack : undefined,
        );
      }
    }
  }

  async subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    _options?: QueueProviderSubscribeOptions,
  ): Promise<QueueSubscription> {
    this.ensureQueue(queueName);
    if (!this.handlers.has(queueName)) {
      this.handlers.set(queueName, new Set());
    }

    const handlers = this.handlers.get(queueName);
    handlers?.add(handler as QueueMessageHandler);

    return {
      close: async () => {
        handlers?.delete(handler as QueueMessageHandler);
      },
    };
  }

  async close(): Promise<void> {
    this.handlers.clear();
    this.queues.clear();
  }

  getMessages(queueName: string): QueueMessage[] {
    return this.queues.get(queueName) ?? [];
  }

  private ensureQueue(queueName: string): void {
    if (!this.queues.has(queueName)) {
      this.queues.set(queueName, []);
    }
  }
}
