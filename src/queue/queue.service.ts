import { Inject, Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { QUEUE_PROVIDER } from './queue.tokens';
import {
  QueueMessageHandler,
  QueueProvider,
  QueuePublishOptions,
  QueueSubscribeOptions,
  QueueSubscription,
} from './queue.types';

@Injectable()
export class QueueService implements OnModuleDestroy {
  private readonly logger = new Logger(QueueService.name);

  constructor(@Inject(QUEUE_PROVIDER) private readonly provider: QueueProvider) {}

  async publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueuePublishOptions,
  ): Promise<void> {
    try {
      await this.provider.publish(queueName, payload, options);
    } catch (error) {
      const providers = this.getProviderNames().join(', ');
      this.logger.error(
        `Queue publish failed for ${queueName} (${providers})`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
  }

  async subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    options?: QueueSubscribeOptions,
  ): Promise<QueueSubscription> {
    try {
      return await this.provider.subscribe(queueName, handler, options);
    } catch (error) {
      const providers = this.getProviderNames().join(', ');
      this.logger.error(
        `Queue subscribe failed for ${queueName} (${providers})`,
        error instanceof Error ? error.stack : undefined,
      );
      throw error;
    }
  }

  getProviderNames(): string[] {
    return this.provider.getProviderNames?.() ?? [this.provider.name];
  }

  async onModuleDestroy(): Promise<void> {
    await this.provider.close();
  }
}
