import { Channel, ChannelModel, ConsumeMessage, connect } from 'amqplib';
import { Logger } from '@nestjs/common';
import { randomUUID } from 'crypto';
import {
  QueueEnvelope,
  QueueMessage,
  QueueMessageHandler,
  QueueProvider,
  QueueProviderPublishOptions,
  QueueProviderSubscribeOptions,
  QueueSubscription,
} from '../queue.types';

export interface RabbitMqQueueProviderOptions {
  uri: string;
  prefetch?: number;
  heartbeat?: number;
}

export class RabbitMqQueueProvider implements QueueProvider {
  public readonly name = 'rabbitmq' as const;
  private connection?: ChannelModel;
  private channel?: Channel;
  private readonly logger = new Logger(RabbitMqQueueProvider.name);

  constructor(private readonly options: RabbitMqQueueProviderOptions) {}

  async publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueueProviderPublishOptions,
  ): Promise<void> {
    const channel = await this.getChannel();
    await channel.assertQueue(queueName, { durable: true });
    const envelope: QueueEnvelope<T> = {
      payload,
      timestamp: Date.now(),
      correlationId: options?.correlationId,
    };

    const ok = channel.sendToQueue(queueName, Buffer.from(JSON.stringify(envelope)), {
      persistent: true,
      headers: options?.attributes,
      correlationId: options?.correlationId,
      messageId: randomUUID(),
    });

    if (!ok) {
      this.logger.warn(`RabbitMQ publish buffer is full for queue ${queueName}`);
    }
  }

  async subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    _options?: QueueProviderSubscribeOptions,
  ): Promise<QueueSubscription> {
    const channel = await this.getChannel();
    await channel.assertQueue(queueName, { durable: true });

    const consumer = await channel.consume(queueName, (message) => {
      if (!message) {
        return;
      }

      this.handleMessage(queueName, message, handler).catch((error) =>
        this.logger.error(`RabbitMQ handler failed: ${(error as Error).message}`),
      );
    }, { noAck: false });

    return {
      close: async () => {
        await channel.cancel(consumer.consumerTag);
      },
    };
  }

  async close(): Promise<void> {
    await this.channel?.close().catch(() => undefined);
    await this.connection?.close().catch(() => undefined);
    this.channel = undefined;
    this.connection = undefined;
  }

  private async handleMessage<T>(
    queueName: string,
    message: ConsumeMessage,
    handler: QueueMessageHandler<T>,
  ) {
    const channel = await this.getChannel();
    try {
      const envelope: QueueEnvelope<T> = JSON.parse(message.content.toString());
      const payload: QueueMessage<T> = {
        id: message.properties.messageId ?? message.fields.deliveryTag.toString(),
        payload: envelope.payload,
        provider: this.name,
        queue: queueName,
        attributes: this.extractHeaders(message),
        raw: message,
        correlationId: envelope.correlationId ?? message.properties.correlationId ?? undefined,
        timestamp: envelope.timestamp ?? Date.now(),
      };

      await handler(payload);
      channel.ack(message);
    } catch (error) {
      this.logger.error(
        `RabbitMQ consumer error for ${queueName}: ${(error as Error).message}`,
        error instanceof Error ? error.stack : undefined,
      );
      channel.nack(message, false, true);
    }
  }

  private extractHeaders(message: ConsumeMessage): Record<string, string> | undefined {
    const headers = message.properties.headers;
    if (!headers) {
      return undefined;
    }

    const result: Record<string, string> = {};
    for (const [key, value] of Object.entries(headers)) {
      if (typeof value === 'string') {
        result[key] = value;
      } else {
        result[key] = JSON.stringify(value);
      }
    }

    return Object.keys(result).length ? result : undefined;
  }

  private async getChannel(): Promise<Channel> {
    if (!this.connection) {
      const url = new URL(this.options.uri);
      if (this.options.heartbeat && !url.searchParams.get('heartbeat')) {
        url.searchParams.set('heartbeat', this.options.heartbeat.toString());
      }
      this.connection = await connect(url.toString());
      this.connection.on('error', (error) =>
        this.logger.error(`RabbitMQ connection error: ${(error as Error).message}`),
      );
      this.connection.on('close', () => this.logger.warn('RabbitMQ connection closed.'));
    }

    if (!this.channel) {
      this.channel = await this.connection.createChannel();
      if (this.options.prefetch && this.options.prefetch > 0) {
        await this.channel.prefetch(this.options.prefetch);
      }
    }

    return this.channel;
  }
}
