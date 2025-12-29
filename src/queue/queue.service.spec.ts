import { QueueProvider, QueueSubscription } from './queue.types';
import { QueueService } from './queue.service';

class StubQueueProvider implements QueueProvider {
  name = 'memory' as const;
  publish = jest.fn().mockResolvedValue(undefined);
  subscribe = jest.fn().mockResolvedValue({ close: jest.fn() } as QueueSubscription);
  close = jest.fn().mockResolvedValue(undefined);
}

describe('QueueService', () => {
  const queueName = 'two-factor-challenges';

  it('publishes using the provider', async () => {
    const provider = new StubQueueProvider();
    const service = new QueueService(provider);

    await service.publish(queueName, { hello: 'world' });

    expect(provider.publish).toHaveBeenCalledWith(queueName, { hello: 'world' }, undefined);
  });

  it('subscribes using the provider', async () => {
    const provider = new StubQueueProvider();
    const closeMock = jest.fn().mockResolvedValue(undefined);
    provider.subscribe.mockResolvedValue({ close: closeMock } as QueueSubscription);
    const service = new QueueService(provider);
    const handler = jest.fn();

    const subscription = await service.subscribe(queueName, handler);

    expect(provider.subscribe).toHaveBeenCalledWith(queueName, handler, undefined);
    await subscription.close();
    expect(closeMock).toHaveBeenCalledTimes(1);
  });

  it('closes the provider on module destroy', async () => {
    const provider = new StubQueueProvider();
    const service = new QueueService(provider);

    await service.onModuleDestroy();

    expect(provider.close).toHaveBeenCalledTimes(1);
  });

  it('exposes the provider name', () => {
    const provider = new StubQueueProvider();
    const service = new QueueService(provider);

    expect(service.getProviderNames()).toEqual(['memory']);
  });
});
