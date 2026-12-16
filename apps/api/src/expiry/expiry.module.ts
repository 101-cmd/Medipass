import { Module } from '@nestjs/common';
import { ExpiryService } from './expiry.service';
import { NotificationsModule } from '../notifications/notifications.module';

@Module({
  imports: [NotificationsModule],
  providers: [ExpiryService],
})
export class ExpiryModule {}
