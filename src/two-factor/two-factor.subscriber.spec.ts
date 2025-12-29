import { ConfigType } from '@nestjs/config';
import twoFactorConfig from '../config/two-factor.config';
import { QueueService } from '../queue/queue.service';
import { TwoFactorSubscriber } from './two-factor.subscriber';

describe('TwoFactorSubscriber', () => {
  const createConfig = (enabled = true): ConfigType<typeof twoFactorConfig> => ({
    queueName: 'two-factor-challenges',
    defaultExpirySeconds: 300,
    subscriber: { enabled },
  });

  it('subscribes when enabled', async () => {
    const close = jest.fn().mockResolvedValue(undefined);
    const queueService = {
      subscribe: jest.fn().mockResolvedValue({ close }),
    } as unknown as QueueService;

    const subscriber = new TwoFactorSubscriber(
      queueService,
      createConfig(true),
    );

    await subscriber.onModuleInit();
    expect(queueService.subscribe).toHaveBeenCalledTimes(1);
    expect(queueService.subscribe).toHaveBeenCalledWith(
      'two-factor-challenges',
      expect.any(Function),
    );

    await subscriber.onModuleDestroy();
    expect(close).toHaveBeenCalledTimes(1);
  });

  it('does not subscribe when disabled', async () => {
    const queueService = {
      subscribe: jest.fn(),
    } as unknown as QueueService;

    const subscriber = new TwoFactorSubscriber(
      queueService,
      createConfig(false),
    );

    await subscriber.onModuleInit();
    expect(queueService.subscribe).not.toHaveBeenCalled();
  });
});
