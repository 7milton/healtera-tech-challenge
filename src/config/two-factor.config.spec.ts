import twoFactorConfig from './two-factor.config';

describe('two-factor config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('defaults to the standard queue name and expiry', () => {
    delete process.env.TWO_FACTOR_QUEUE_NAME;
    delete process.env.TWO_FACTOR_DEFAULT_EXPIRY_SECONDS;

    const config = twoFactorConfig();

    expect(config.queueName).toBe('two-factor-challenges');
    expect(config.defaultExpirySeconds).toBe(300);
  });

  it('clamps expiry to the minimum', () => {
    process.env.TWO_FACTOR_DEFAULT_EXPIRY_SECONDS = '10';

    const config = twoFactorConfig();

    expect(config.defaultExpirySeconds).toBe(300);
  });

  it('respects subscriber enabled flag', () => {
    process.env.TWO_FACTOR_SUBSCRIBER_ENABLED = 'false';

    const config = twoFactorConfig();

    expect(config.subscriber.enabled).toBe(false);
  });
});
