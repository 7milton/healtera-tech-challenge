import { plainToInstance } from 'class-transformer';
import {
  IsBooleanString,
  IsInt,
  IsOptional,
  IsString,
  Min,
  validateSync,
} from 'class-validator';

class EnvironmentVariables {
  @IsOptional()
  @IsString()
  QUEUE_PROVIDER?: string;

  @IsOptional()
  @IsString()
  SQS_REGION?: string;

  @IsOptional()
  @IsString()
  SQS_ENDPOINT?: string;

  @IsOptional()
  @IsString()
  SQS_ACCESS_KEY_ID?: string;

  @IsOptional()
  @IsString()
  SQS_SECRET_ACCESS_KEY?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  SQS_WAIT_TIME_SECONDS?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  SQS_VISIBILITY_TIMEOUT_SECONDS?: number;

  @IsOptional()
  @IsString()
  RABBITMQ_URI?: string;

  @IsOptional()
  @IsInt()
  @Min(1)
  RABBITMQ_PREFETCH?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  RABBITMQ_HEARTBEAT?: number;

  @IsOptional()
  @IsString()
  SQL_CONNECTION_STRING?: string;

  @IsOptional()
  @IsString()
  SQL_TABLE_NAME?: string;

  @IsOptional()
  @IsInt()
  @Min(0)
  SQL_POLL_INTERVAL_MS?: number;

  @IsOptional()
  @IsInt()
  @Min(0)
  SQL_VISIBILITY_TIMEOUT_SECONDS?: number;

  @IsOptional()
  @IsInt()
  @Min(1)
  SQL_MAX_BATCH_SIZE?: number;

  @IsOptional()
  @IsString()
  TWO_FACTOR_QUEUE_NAME?: string;

  @IsOptional()
  @IsInt()
  @Min(30)
  TWO_FACTOR_DEFAULT_EXPIRY_SECONDS?: number;

  @IsOptional()
  @IsBooleanString()
  TWO_FACTOR_SUBSCRIBER_ENABLED?: string;
}

const formatErrors = (errors: ReturnType<typeof validateSync>): string => {
  return errors
    .map((error) => Object.values(error.constraints ?? {}).join(', '))
    .filter(Boolean)
    .join('; ');
};

export const validateEnvironment = (config: Record<string, unknown>) => {
  const validated = plainToInstance(EnvironmentVariables, config, {
    enableImplicitConversion: true,
  });
  const errors = validateSync(validated, { skipMissingProperties: true });
  if (errors.length > 0) {
    throw new Error(`Environment validation failed: ${formatErrors(errors)}`);
  }

  return config;
};
