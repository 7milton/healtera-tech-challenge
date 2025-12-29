import { ConfigModule, ConfigType } from '@nestjs/config';
import { Test } from '@nestjs/testing';
import twoFactorConfig from '../src/config/two-factor.config';
import { QueueService } from '../src/queue/queue.service';
import { TwoFactorController } from '../src/two-factor/two-factor.controller';
import { TwoFactorService } from '../src/two-factor/two-factor.service';
import { INestApplication, ValidationPipe } from '@nestjs/common';
import request from 'supertest';

const twoFactorSettings: ConfigType<typeof twoFactorConfig> = {
  queueName: 'two-factor-challenges',
  defaultExpirySeconds: 300,
  subscriber: { enabled: true },
};

describe('TwoFactorController (e2e)', () => {
  let app: INestApplication;
  const queueService: jest.Mocked<QueueService> = {
    publish: jest.fn().mockResolvedValue(undefined),
    subscribe: jest.fn(),
    getProviderNames: jest.fn().mockReturnValue(['sqs']),
  } as unknown as jest.Mocked<QueueService>;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [ConfigModule.forRoot({ isGlobal: true })],
      controllers: [TwoFactorController],
      providers: [
        TwoFactorService,
        { provide: QueueService, useValue: queueService },
        { provide: twoFactorConfig.KEY, useValue: twoFactorSettings },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    app.useGlobalPipes(
      new ValidationPipe({
        whitelist: true,
        transform: true,
        transformOptions: { enableImplicitConversion: true },
      }),
    );
    await app.init();
  });

  afterEach(() => {
    queueService.publish.mockClear();
  });

  afterAll(async () => {
    await app.close();
  });

  it('creates a challenge', async () => {
    const response = await request(app.getHttpServer())
      .post('/two-factor/challenges')
      .send({
        userId: 'user-1',
        destination: '+12065550123',
        channel: 'sms',
        code: '654321',
      });

    expect(response.statusCode).toBe(201);
    expect(response.body).toMatchObject({
      queue: 'two-factor-challenges',
      providers: ['sqs'],
    });
    expect(queueService.publish).toHaveBeenCalledTimes(1);
  });

  it('returns the active provider', async () => {
    const response = await request(app.getHttpServer()).get('/two-factor/providers');
    expect(response.statusCode).toBe(200);
    expect(response.body).toEqual({ providers: ['sqs'] });
  });

  it('rejects requests without a code or totp', async () => {
    const response = await request(app.getHttpServer())
      .post('/two-factor/challenges')
      .send({
        userId: 'user-1',
        destination: '+12065550123',
        channel: 'sms',
      });

    expect(response.statusCode).toBe(400);
  });

  it('rejects invalid channels', async () => {
    const response = await request(app.getHttpServer())
      .post('/two-factor/challenges')
      .send({
        userId: 'user-1',
        destination: '+12065550123',
        channel: 'push',
        code: '654321',
      });

    expect(response.statusCode).toBe(400);
  });
});
