import { SqlQueueProvider } from './sql.queue-provider';

describe('SqlQueueProvider', () => {
  const baseOptions = {
    connectionString: 'postgres://postgres:postgres@localhost:5432/queue',
    tableName: 'queue_messages',
    pollingIntervalMs: 500,
    visibilityTimeoutSeconds: 30,
    maxBatchSize: 10,
  };

  it('rejects invalid table names', () => {
    expect(
      () =>
        new SqlQueueProvider({
          ...baseOptions,
          tableName: 'queue-messages',
        }),
    ).toThrow('SQL_TABLE_NAME must contain only letters, numbers, underscores, and dots.');
  });

  it('accepts valid table names', async () => {
    const provider = new SqlQueueProvider(baseOptions);
    expect(provider.name).toBe('sql');
    await provider.close();
  });
});
