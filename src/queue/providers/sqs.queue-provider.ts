import {
  CreateQueueCommand,
  DeleteMessageCommand,
  GetQueueUrlCommand,
  MessageAttributeValue,
  ReceiveMessageCommand,
  SendMessageCommand,
  SQSClient,
} from '@aws-sdk/client-sqs';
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

const delay = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));

export interface SqsQueueProviderOptions {
  region: string;
  endpoint?: string;
  credentials?: {
    accessKeyId: string;
    secretAccessKey: string;
  };
  waitTimeSeconds: number;
  visibilityTimeoutSeconds: number;
}

export class SqsQueueProvider implements QueueProvider {
  public readonly name = 'sqs' as const;
  private readonly client: SQSClient;
  private readonly logger = new Logger(SqsQueueProvider.name);
  private readonly queueUrlCache = new Map<string, string>();
  private readonly subscriptions = new Set<AbortController>();

  constructor(private readonly options: SqsQueueProviderOptions) {
    this.client = new SQSClient({
      region: options.region,
      endpoint: options.endpoint,
      credentials: options.credentials,
    });
  }

  private async ensureQueue(queueName: string): Promise<void> {
    if (this.queueUrlCache.has(queueName)) {
      return;
    }

    try {
      await this.client.send(
        new CreateQueueCommand({
          QueueName: queueName,
        }),
      );
    } catch (error) {
      const err = error as Error;
      this.logger.debug(
        `Queue ${queueName} exists already or will be re-used (${err.message})`,
      );
    }

    const urlResult = await this.client.send(
      new GetQueueUrlCommand({
        QueueName: queueName,
      }),
    );

    if (!urlResult.QueueUrl) {
      throw new Error(`Unable to resolve SQS queue URL for ${queueName}`);
    }

    this.queueUrlCache.set(queueName, urlResult.QueueUrl);
  }

  async publish<T = unknown>(
    queueName: string,
    payload: T,
    options?: QueueProviderPublishOptions,
  ): Promise<void> {
    const queueUrl = await this.resolveQueueUrl(queueName);
    const envelope: QueueEnvelope<T> = {
      payload,
      timestamp: Date.now(),
      correlationId: options?.correlationId,
    };

    await this.client.send(
      new SendMessageCommand({
        QueueUrl: queueUrl,
        MessageBody: JSON.stringify(envelope),
        MessageAttributes: this.serializeAttributes(options?.attributes),
      }),
    );
  }

  async subscribe<T = unknown>(
    queueName: string,
    handler: QueueMessageHandler<T>,
    options?: QueueProviderSubscribeOptions,
  ): Promise<QueueSubscription> {
    const queueUrl = await this.resolveQueueUrl(queueName);
    const controller = new AbortController();
    this.subscriptions.add(controller);
    const subscribeOptions = this.resolveSubscribeOptions(options);

    this.pollMessages(queueName, queueUrl, handler, subscribeOptions, controller).catch(
      (error) =>
        this.logger.error(`SQS subscribe loop crashed: ${(error as Error).message}`),
    );

    return {
      close: async () => {
        controller.abort();
        this.subscriptions.delete(controller);
      },
    };
  }

  async close(): Promise<void> {
    for (const controller of this.subscriptions) {
      controller.abort();
    }
    this.subscriptions.clear();
    this.client.destroy();
  }

  private async resolveQueueUrl(queueName: string): Promise<string> {
    if (!this.queueUrlCache.has(queueName)) {
      await this.ensureQueue(queueName);
    }

    const url = this.queueUrlCache.get(queueName);
    if (!url) {
      throw new Error(`Queue URL missing for ${queueName}`);
    }
    return url;
  }

  private resolveSubscribeOptions(options?: QueueProviderSubscribeOptions) {
    return {
      batchSize: options?.batchSize ?? 1,
      pollingIntervalMs: options?.pollingIntervalMs ?? 200,
      waitTimeSeconds: options?.waitTimeSeconds ?? this.options.waitTimeSeconds,
      visibilityTimeoutSeconds:
        options?.visibilityTimeoutSeconds ?? this.options.visibilityTimeoutSeconds,
    };
  }

  private async pollMessages<T>(
    queueName: string,
    queueUrl: string,
    handler: QueueMessageHandler<T>,
    options: {
      batchSize: number;
      pollingIntervalMs: number;
      waitTimeSeconds: number;
      visibilityTimeoutSeconds: number;
    },
    controller: AbortController,
  ): Promise<void> {
    while (!controller.signal.aborted) {
      try {
        const messages = await this.receiveMessages(queueUrl, options);
        if (!messages.length) {
          await delay(options.pollingIntervalMs);
          continue;
        }

        for (const message of messages) {
          if (!message.ReceiptHandle) {
            continue;
          }
          await this.handleMessage(queueName, queueUrl, message, handler);
        }
      } catch (error) {
        if (!controller.signal.aborted) {
          this.logger.error(
            `SQS polling failed for ${queueName}: ${(error as Error).message}`,
          );
          await delay(1000);
        }
      }
    }
  }

  private async receiveMessages(
    queueUrl: string,
    options: {
      batchSize: number;
      waitTimeSeconds: number;
      visibilityTimeoutSeconds: number;
    },
  ) {
    const response = await this.client.send(
      new ReceiveMessageCommand({
        QueueUrl: queueUrl,
        AttributeNames: ['All'],
        MessageAttributeNames: ['All'],
        MaxNumberOfMessages: options.batchSize,
        WaitTimeSeconds: options.waitTimeSeconds,
        VisibilityTimeout: options.visibilityTimeoutSeconds,
      }),
    );

    return response.Messages ?? [];
  }

  private async handleMessage<T>(
    queueName: string,
    queueUrl: string,
    message: any,
    handler: QueueMessageHandler<T>,
  ): Promise<void> {
    try {
      const queueMessage: QueueMessage<T> = this.deserializeMessage<T>(queueName, message);
      await handler(queueMessage);
      await this.client.send(
        new DeleteMessageCommand({
          QueueUrl: queueUrl,
          ReceiptHandle: message.ReceiptHandle,
        }),
      );
    } catch (error) {
      this.logger.error(
        `Error while handling SQS message from ${queueName}: ${(error as Error).message}`,
        error instanceof Error ? error.stack : undefined,
      );
    }
  }

  private serializeAttributes(attributes?: Record<string, string>) {
    if (!attributes) {
      return undefined;
    }

    const messageAttributes: Record<string, { DataType: string; StringValue: string }> = {};
    for (const [key, value] of Object.entries(attributes)) {
      messageAttributes[key] = {
        DataType: 'String',
        StringValue: value,
      };
    }

    return messageAttributes;
  }

  private deserializeMessage<T>(queueName: string, message: any): QueueMessage<T> {
    let body: QueueEnvelope<T>;
    try {
      body = JSON.parse(message.Body ?? '{}');
    } catch (error) {
      this.logger.error(
        `Could not parse SQS body for queue ${queueName}: ${(error as Error).message}`,
      );
      body = { payload: undefined as T, timestamp: Date.now() };
    }
    const envelope: QueueEnvelope<T> = body;
    const attributes = message.MessageAttributes
      ? Object.entries(message.MessageAttributes).reduce<Record<string, string>>(
          (acc, [key, attr]) => {
            const attribute = attr as MessageAttributeValue;
            if (attribute.StringValue) {
              acc[key] = attribute.StringValue;
            }
            return acc;
          },
          {},
        )
      : undefined;

    return {
      id: message.MessageId ?? randomUUID(),
      payload: envelope.payload,
      provider: this.name,
      queue: queueName,
      attributes,
      raw: message,
      correlationId: envelope.correlationId,
      timestamp: envelope.timestamp ?? Date.now(),
    };
  }
}
