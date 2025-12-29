import queueConfig from './queue.config';

describe('queue config', () => {
  const originalEnv = process.env;

  beforeEach(() => {
    process.env = { ...originalEnv };
  });

  afterEach(() => {
    process.env = originalEnv;
  });

  it('defaults to the SQS provider', () => {
    delete process.env.QUEUE_PROVIDER;
    const config = queueConfig();

    expect(config.provider).toBe('sqs');
    expect(config.sqs).toBeDefined();
    expect(config.rabbitmq).toBeUndefined();
    expect(config.sql).toBeUndefined();
  });

  it('loads SQL settings when SQL is selected', () => {
    process.env.QUEUE_PROVIDER = 'sql';
    process.env.SQL_CONNECTION_STRING = 'postgres://test:test@localhost:5432/queue';
    process.env.SQL_TABLE_NAME = 'queue_messages_test';

    const config = queueConfig();

    expect(config.provider).toBe('sql');
    expect(config.sql?.connectionString).toBe(
      'postgres://test:test@localhost:5432/queue',
    );
    expect(config.sql?.tableName).toBe('queue_messages_test');
  });

  it('rejects multiple providers', () => {
    process.env.QUEUE_PROVIDER = 'sqs,rabbitmq';
    expect(() => queueConfig()).toThrow(
      'Only one queue provider can be configured. Use QUEUE_PROVIDER with a single value.',
    );
  });

  it('rejects unknown providers', () => {
    process.env.QUEUE_PROVIDER = 'unknown';
    expect(() => queueConfig()).toThrow('QUEUE_PROVIDER must be one of');
  });
});
