import { BadRequestException, Inject, Injectable, Logger } from '@nestjs/common';
import { ConfigType } from '@nestjs/config';
import twoFactorConfig from '../config/two-factor.config';
import { QueueService } from '../queue/queue.service';
import { QueuePublishOptions } from '../queue/queue.types';
import { CreateTwoFactorChallengeDto } from './dto/create-two-factor-challenge.dto';
import { TwoFactorChallenge } from './entities/two-factor-challenge.entity';

@Injectable()
export class TwoFactorService {
  private readonly logger = new Logger(TwoFactorService.name);

  constructor(
    private readonly queueService: QueueService,
    @Inject(twoFactorConfig.KEY)
    private readonly options: ConfigType<typeof twoFactorConfig>,
  ) {}

  async createChallenge(dto: CreateTwoFactorChallengeDto) {
    const createdAt = new Date();
    const code = this.resolveCode(dto);
    const expiresAt = this.resolveExpiry(dto.expiresAt, createdAt);
    const challenge = TwoFactorChallenge.create({
      destination: dto.destination,
      channel: dto.channel,
      code,
      createdAt,
      expiresAt,
      metadata: dto.metadata,
    });

    const message = challenge.toMessage();
    const publishOptions: QueuePublishOptions = {
      correlationId: message.challengeId,
      attributes: {
        channel: message.channel,
      },
    };

    await this.queueService.publish(this.options.queueName, message, publishOptions);

    const providers = this.queueService.getProviderNames().join(', ');
    this.logger.log(
      `Enqueued challenge ${message.challengeId} for user ${dto.userId} via ${providers}`,
    );

    return {
      challengeId: message.challengeId,
      queue: this.options.queueName,
      providers: this.queueService.getProviderNames(),
      createdAt: message.createdAt,
      expiresAt: message.expiresAt,
    };
  }

  getProviderNames(): string[] {
    return this.queueService.getProviderNames();
  }

  private resolveCode(dto: CreateTwoFactorChallengeDto): string {
    const code = dto.code ?? dto.totp;
    if (!code) {
      throw new BadRequestException('Either code or totp must be provided.');
    }

    return code;
  }

  private resolveExpiry(expiresAt: string | undefined, createdAt: Date): Date {
    if (expiresAt) {
      const parsed = new Date(expiresAt);
      if (Number.isNaN(parsed.getTime())) {
        throw new BadRequestException('expiresAt must be a valid ISO-8601 timestamp.');
      }
      if (parsed.getTime() <= createdAt.getTime()) {
        throw new BadRequestException('expiresAt must be in the future.');
      }

      return parsed;
    }

    return new Date(createdAt.getTime() + this.options.defaultExpirySeconds * 1000);
  }

}
