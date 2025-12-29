import { TwoFactorChallenge, TwoFactorChannel } from './two-factor-challenge.entity';

describe('TwoFactorChallenge', () => {
  it('creates a challenge message', () => {
    const createdAt = new Date('2024-01-01T12:00:00.000Z');
    const expiresAt = new Date('2024-01-01T12:05:00.000Z');

    const challenge = TwoFactorChallenge.create({
      destination: '+12065550123',
      channel: TwoFactorChannel.SMS,
      code: '123456',
      createdAt,
      expiresAt,
      metadata: { ip: '127.0.0.1' },
    });

    const message = challenge.toMessage();
    expect(message.destination).toBe('+12065550123');
    expect(message.channel).toBe(TwoFactorChannel.SMS);
    expect(message.code).toBe('123456');
    expect(message.createdAt).toBe(createdAt.toISOString());
    expect(message.expiresAt).toBe(expiresAt.toISOString());
    expect(message.metadata).toEqual({ ip: '127.0.0.1' });
  });

  it('defaults metadata to an empty object', () => {
    const createdAt = new Date('2024-01-01T12:00:00.000Z');
    const expiresAt = new Date('2024-01-01T12:05:00.000Z');

    const challenge = TwoFactorChallenge.create({
      destination: '+12065550123',
      channel: TwoFactorChannel.EMAIL,
      code: '654321',
      createdAt,
      expiresAt,
    });

    expect(challenge.toMessage().metadata).toEqual({});
  });

  it('rejects non-future expiry times', () => {
    const createdAt = new Date('2024-01-01T12:00:00.000Z');
    const expiresAt = new Date('2024-01-01T12:00:00.000Z');

    expect(() =>
      TwoFactorChallenge.create({
        destination: '+12065550123',
        channel: TwoFactorChannel.APP,
        code: '111111',
        createdAt,
        expiresAt,
      }),
    ).toThrow('expiresAt must be after createdAt.');
  });
});
