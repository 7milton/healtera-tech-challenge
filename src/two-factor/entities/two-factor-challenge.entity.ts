import { randomUUID } from 'crypto';

export enum TwoFactorChannel {
  SMS = 'sms',
  EMAIL = 'email',
  APP = 'app',
}

export interface CreateTwoFactorChallengeProps {
  destination: string;
  channel: TwoFactorChannel;
  code: string;
  createdAt: Date;
  expiresAt: Date;
  metadata?: Record<string, unknown>;
  challengeId?: string;
}

export interface TwoFactorChallengeMessage {
  challengeId: string;
  channel: TwoFactorChannel;
  destination: string;
  code: string;
  createdAt: string;
  expiresAt: string;
  metadata: Record<string, unknown>;
}

export class TwoFactorChallenge {
  private constructor(private readonly message: TwoFactorChallengeMessage) {}

  static create(props: CreateTwoFactorChallengeProps): TwoFactorChallenge {
    if (props.expiresAt.getTime() <= props.createdAt.getTime()) {
      throw new Error('expiresAt must be after createdAt.');
    }

    return new TwoFactorChallenge({
      challengeId: props.challengeId ?? randomUUID(),
      channel: props.channel,
      destination: props.destination,
      code: props.code,
      createdAt: props.createdAt.toISOString(),
      expiresAt: props.expiresAt.toISOString(),
      metadata: props.metadata ?? {},
    });
  }

  toMessage(): TwoFactorChallengeMessage {
    return this.message;
  }
}
