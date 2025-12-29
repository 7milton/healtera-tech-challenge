import { Module } from '@nestjs/common';
import { TwoFactorController } from './two-factor.controller';
import { TwoFactorService } from './two-factor.service';
import { TwoFactorSubscriber } from './two-factor.subscriber';

@Module({
  controllers: [TwoFactorController],
  providers: [TwoFactorService, TwoFactorSubscriber],
  exports: [TwoFactorService],
})
export class TwoFactorModule {}
