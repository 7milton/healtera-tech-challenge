import { ConfigType } from '@nestjs/config';
import twoFactorConfig from '../config/two-factor.config';
import { QueueService } from '../queue/queue.service';
import { TwoFactorService } from './two-factor.service';
import { TwoFactorChannel } from './entities/two-factor-challenge.entity';

const createTwoFactorSettings = (
  overrides?: Partial<ConfigType<typeof twoFactorConfig>>,
): ConfigType<typeof twoFactorConfig> => ({
  queueName: overrides?.queueName ?? 'two-factor-challenges',
  defaultExpirySeconds: overrides?.defaultExpirySeconds ?? 300,
  subscriber: {
    enabled: overrides?.subscriber?.enabled ?? true,
  },
});

const createQueueServiceMock = () => ({
  publish: jest.fn().mockResolvedValue(undefined),
  subscribe: jest.fn(),
  getProviderNames: jest.fn().mockReturnValue(['sqs']),
});

describe('TwoFactorService', () => {
  const baseRequest = {
    userId: 'user-1',
    destination: '+12065550123',
    channel: TwoFactorChannel.SMS,
    code: '123456',
  };

  it('creates and publishes a challenge message', async () => {
    const queueService = createQueueServiceMock();
    const service = new TwoFactorService(
      queueService as unknown as QueueService,
      createTwoFactorSettings({ defaultExpirySeconds: 60 }),
    );

    const result = await service.createChallenge(baseRequest);

    expect(queueService.publish).toHaveBeenCalledTimes(1);
    const [queueName, payload, options] = queueService.publish.mock.calls[0];
    expect(queueName).toBe('two-factor-challenges');
    expect(payload.destination).toBe('+12065550123');
    expect(options?.correlationId).toBeDefined();
    expect(result.queue).toBe('two-factor-challenges');
    expect(result.providers).toEqual(['sqs']);
  });

  it('accepts totp as the code source', async () => {
    const queueService = createQueueServiceMock();
    const service = new TwoFactorService(
      queueService as unknown as QueueService,
      createTwoFactorSettings(),
    );

    await service.createChallenge({
      ...baseRequest,
      code: undefined,
      totp: '999999',
    });

    const [, payload, options] = queueService.publish.mock.calls[0];
    expect(payload.code).toBe('999999');
    expect(options?.correlationId).toBeDefined();
  });

  it('exposes the active provider', () => {
    const queueService = createQueueServiceMock();
    const service = new TwoFactorService(
      queueService as unknown as QueueService,
      createTwoFactorSettings(),
    );

    expect(service.getProviderNames()).toEqual(['sqs']);
  });

  it('rejects requests without a code or totp', async () => {
    const queueService = createQueueServiceMock();
    const service = new TwoFactorService(
      queueService as unknown as QueueService,
      createTwoFactorSettings(),
    );

    await expect(
      service.createChallenge({
        ...baseRequest,
        code: undefined,
        totp: undefined,
      }),
    ).rejects.toThrow('Either code or totp must be provided.');
  });

  it('rejects invalid expiry timestamps', async () => {
    const queueService = createQueueServiceMock();
    const service = new TwoFactorService(
      queueService as unknown as QueueService,
      createTwoFactorSettings(),
    );

    await expect(
      service.createChallenge({
        ...baseRequest,
        expiresAt: 'not-a-date',
      }),
    ).rejects.toThrow('expiresAt must be a valid ISO-8601 timestamp.');
  });

  it('rejects past expiry timestamps', async () => {
    const queueService = createQueueServiceMock();
    const service = new TwoFactorService(
      queueService as unknown as QueueService,
      createTwoFactorSettings(),
    );

    await expect(
      service.createChallenge({
        ...baseRequest,
        expiresAt: new Date(Date.now() - 1000).toISOString(),
      }),
    ).rejects.toThrow('expiresAt must be in the future.');
  });
});
