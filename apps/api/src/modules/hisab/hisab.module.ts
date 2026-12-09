import { Module } from '@nestjs/common';
import { HisabController } from './hisab.controller';
import { HisabService } from './hisab.service';

@Module({
  controllers: [HisabController],
  providers: [HisabService],
  exports: [HisabService],
})
export class HisabModule {}
