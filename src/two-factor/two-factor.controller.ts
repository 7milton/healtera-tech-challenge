import { Body, Controller, Get, Post } from '@nestjs/common';
import { TwoFactorService } from './two-factor.service';
import { CreateTwoFactorChallengeDto } from './dto/create-two-factor-challenge.dto';

@Controller('two-factor')
export class TwoFactorController {
  constructor(private readonly service: TwoFactorService) {}

  @Post('challenges')
  async requestChallenge(@Body() dto: CreateTwoFactorChallengeDto) {
    return this.service.createChallenge(dto);
  }

  @Get('providers')
  getProviders() {
    return { providers: this.service.getProviderNames() };
  }
}
