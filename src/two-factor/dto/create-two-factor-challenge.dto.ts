import { IsEnum, IsISO8601, IsObject, IsOptional, IsString, MaxLength } from 'class-validator';
import { TwoFactorChannel } from '../entities/two-factor-challenge.entity';

export class CreateTwoFactorChallengeDto {
  @IsString()
  @MaxLength(128)
  userId!: string;

  @IsString()
  @MaxLength(256)
  destination!: string;

  @IsEnum(TwoFactorChannel)
  channel!: TwoFactorChannel;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  code?: string;

  @IsOptional()
  @IsString()
  @MaxLength(64)
  totp?: string;

  @IsOptional()
  @IsISO8601()
  expiresAt?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, unknown>;
}
