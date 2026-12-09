import { Module } from '@nestjs/common';
import { HisabModule } from '../hisab/hisab.module';
import { ReportsController } from './reports.controller';
import { ReportsService } from './reports.service';

@Module({
  imports: [HisabModule],
  controllers: [ReportsController],
  providers: [ReportsService],
})
export class ReportsModule {}
