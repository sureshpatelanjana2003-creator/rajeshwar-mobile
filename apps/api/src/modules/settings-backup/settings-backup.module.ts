import { Module } from '@nestjs/common';
import { SettingsBackupController } from './settings-backup.controller';
import { SettingsBackupService } from './settings-backup.service';

@Module({
  controllers: [SettingsBackupController],
  providers: [SettingsBackupService],
  exports: [SettingsBackupService],
})
export class SettingsBackupModule {}
