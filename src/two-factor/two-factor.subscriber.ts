import { Inject, Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import twoFactorConfig from '../config/two-factor.config';
import { QueueService } from '../queue/queue.service';
import { QueueSubscription } from '../queue/queue.types';
import { TwoFactorChallengeMessage } from './entities/two-factor-challenge.entity';

@Injectable()
export class TwoFactorSubscriber implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(TwoFactorSubscriber.name);
  private subscription?: QueueSubscription;
  private readonly queueName: string;

  constructor(
    private readonly queueService: QueueService,
    @Inject(twoFactorConfig.KEY)
    private readonly twoFactorOptions: ConfigType<typeof twoFactorConfig>,
  ) {
    this.queueName = this.twoFactorOptions.queueName;
  }

  async onModuleInit(): Promise<void> {
    const enabled = this.twoFactorOptions.subscriber.enabled;
    if (!enabled) {
      this.logger.log('Internal two-factor subscriber disabled.');
      return;
    }

    this.subscription = await this.queueService.subscribe<TwoFactorChallengeMessage>(
      this.queueName,
      async (message) => {
        this.logger.log(
          `Processing challenge ${message.payload.challengeId} (${message.payload.channel}) ` +
            `for ${message.payload.destination} from ${message.provider}`,
        );
      },
    );
  }

  async onModuleDestroy(): Promise<void> {
    if (this.subscription) {
      await this.subscription.close();
    }
  }

}
