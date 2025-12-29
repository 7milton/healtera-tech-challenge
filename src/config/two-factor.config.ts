import { registerAs } from '@nestjs/config';

export interface TwoFactorConfig {
  queueName: string;
  defaultExpirySeconds: number;
  subscriber: {
    enabled: boolean;
  };
}

export default registerAs('twoFactor', (): TwoFactorConfig => {
  const queueName = process.env.TWO_FACTOR_QUEUE_NAME ?? 'two-factor-challenges';
  const expiry = Number(process.env.TWO_FACTOR_DEFAULT_EXPIRY_SECONDS ?? '300');
  const defaultExpirySeconds = Number.isFinite(expiry) && expiry >= 30 ? expiry : 300;

  return {
    queueName,
    defaultExpirySeconds,
    subscriber: {
      enabled: process.env.TWO_FACTOR_SUBSCRIBER_ENABLED !== 'false',
    },
  };
});
