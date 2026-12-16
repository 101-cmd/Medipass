import { Module } from '@nestjs/common';
import { ApprovalsController } from './approvals.controller';
import { ApprovalsService } from './approvals.service';
import { AuthorizationsModule } from '../authorizations/authorizations.module';
import { RequestsModule } from '../requests/requests.module';

@Module({
  imports: [AuthorizationsModule, RequestsModule],
  controllers: [ApprovalsController],
  providers: [ApprovalsService],
})
export class ApprovalsModule {}
