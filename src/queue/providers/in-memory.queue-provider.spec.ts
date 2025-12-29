import { Logger } from '@nestjs/common';
import { InMemoryQueueProvider } from './in-memory.queue-provider';

describe('InMemoryQueueProvider', () => {
  const queueName = 'two-factor-challenges';
  let loggerErrorSpy: jest.SpyInstance;

  beforeEach(() => {
    loggerErrorSpy = jest.spyOn(Logger.prototype, 'error').mockImplementation(() => undefined);
  });

  afterEach(() => {
    loggerErrorSpy.mockRestore();
  });

  it('stores published messages', async () => {
    const provider = new InMemoryQueueProvider();
    await provider.publish(queueName, { hello: 'world' });

    const messages = provider.getMessages(queueName);
    expect(messages).toHaveLength(1);
    expect(messages[0].payload).toEqual({ hello: 'world' });
    expect(messages[0].provider).toBe('memory');
  });

  it('delivers messages to subscribers', async () => {
    const provider = new InMemoryQueueProvider();
    const handler = jest.fn();

    const subscription = await provider.subscribe(queueName, handler);
    await provider.publish(queueName, { event: 'created' });

    expect(handler).toHaveBeenCalledTimes(1);
    await subscription.close();
  });

  it('stops delivering after close', async () => {
    const provider = new InMemoryQueueProvider();
    const handler = jest.fn();

    const subscription = await provider.subscribe(queueName, handler);
    await subscription.close();
    await provider.publish(queueName, { event: 'ignored' });

    expect(handler).not.toHaveBeenCalled();
  });

  it('continues delivering when a handler fails', async () => {
    const provider = new InMemoryQueueProvider();
    const failingHandler = jest.fn().mockRejectedValue(new Error('boom'));
    const handler = jest.fn();

    await provider.subscribe(queueName, failingHandler);
    await provider.subscribe(queueName, handler);

    await expect(provider.publish(queueName, { event: 'created' })).resolves.toBeUndefined();
    expect(failingHandler).toHaveBeenCalledTimes(1);
    expect(handler).toHaveBeenCalledTimes(1);
    expect(loggerErrorSpy).toHaveBeenCalled();
  });
});
