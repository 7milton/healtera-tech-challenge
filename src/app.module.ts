import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import queueConfig from './config/queue.config';
import twoFactorConfig from './config/two-factor.config';
import { validateEnvironment } from './config/env.validation';
import { QueueModule } from './queue/queue.module';
import { TwoFactorModule } from './two-factor/two-factor.module';

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      envFilePath: ['.env.local', '.env'],
      load: [queueConfig, twoFactorConfig],
      validate: validateEnvironment,
    }),
    QueueModule.registerAsync(),
    TwoFactorModule,
  ],
})
export class AppModule {}
