import { Module } from '@nestjs/common';
import { FinanceEmiController } from './finance-emi.controller';
import { FinanceEmiService } from './finance-emi.service';

@Module({
  controllers: [FinanceEmiController],
  providers: [FinanceEmiService],
  exports: [FinanceEmiService],
})
export class FinanceEmiModule {}
