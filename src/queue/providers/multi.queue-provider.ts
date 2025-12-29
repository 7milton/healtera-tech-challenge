import {
  QueueMessageHandler,
  QueueProvider,
  QueueProviderName,
  QueueProviderPublishOptions,
  QueueProviderSubscribeOptions,
  QueueSubscription,
} from '../queue.types';

export class MultiQueueProvider implements QueueProvider {
  public readonly name = 'multi' as const;

  constructor(private readonly providers: QueueProvider[]) {}

  getProviderNames(): QueueProviderName[] {
    return this.providers.map((provider) => provider.name as QueueProviderName);
  }

  async publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueueProviderPublishOptions,
  ): Promise<void> {
    await Promise.all(
      this.providers.map((provider) =>
        provider.publish(queueName, payload, options),
      ),
    );
  }

  async subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    options?: QueueProviderSubscribeOptions,
  ): Promise<QueueSubscription> {
    const subscriptions: QueueSubscription[] = [];
    try {
      for (const provider of this.providers) {
        const subscription = await provider.subscribe(queueName, handler, options);
        subscriptions.push(subscription);
      }
    } catch (error) {
      await Promise.all(
        subscriptions.map((subscription) =>
          Promise.resolve(subscription.close()).catch(() => undefined),
        ),
      );
      throw error;
    }

    return {
      close: async () => {
        await Promise.all(
          subscriptions.map((subscription) =>
            Promise.resolve(subscription.close()).catch(() => undefined),
          ),
        );
      },
    };
  }

  async close(): Promise<void> {
    await Promise.all(
      this.providers.map((provider) =>
        provider.close().catch(() => undefined),
      ),
    );
  }
}
