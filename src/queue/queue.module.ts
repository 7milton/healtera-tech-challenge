import { DynamicModule, Global, Module } from '@nestjs/common';
import { ConfigModule, ConfigType } from '@nestjs/config';
import queueConfig from '../config/queue.config';
import { QueueService } from './queue.service';
import { QueueProvider } from './queue.types';
import { QUEUE_PROVIDER } from './queue.tokens';
import { InMemoryQueueProvider } from './providers/in-memory.queue-provider';
import { MultiQueueProvider } from './providers/multi.queue-provider';
import { RabbitMqQueueProvider } from './providers/rabbitmq.queue-provider';
import { SqsQueueProvider } from './providers/sqs.queue-provider';
import { SqlQueueProvider } from './providers/sql.queue-provider';

@Global()
@Module({})
export class QueueModule {
  static registerAsync(): DynamicModule {
    return {
      module: QueueModule,
      imports: [ConfigModule.forFeature(queueConfig)],
      providers: [
        {
          provide: QUEUE_PROVIDER,
          inject: [queueConfig.KEY],
          useFactory: (config: ConfigType<typeof queueConfig>): QueueProvider => {
            const providers = config.providers.map((provider) => {
              switch (provider) {
                case 'sqs': {
                  if (!config.sqs) {
                    throw new Error('SQS configuration is missing.');
                  }
                  return new SqsQueueProvider(config.sqs);
                }
                case 'rabbitmq': {
                  if (!config.rabbitmq) {
                    throw new Error('RabbitMQ configuration is missing.');
                  }
                  return new RabbitMqQueueProvider(config.rabbitmq);
                }
                case 'sql': {
                  if (!config.sql) {
                    throw new Error('SQL configuration is missing.');
                  }
                  return new SqlQueueProvider(config.sql);
                }
                case 'memory':
                  return new InMemoryQueueProvider();
              }
            });

            if (providers.length === 1) {
              return providers[0];
            }

            return new MultiQueueProvider(providers);
          },
        },
        QueueService,
      ],
      exports: [QueueService],
    };
  }
}
