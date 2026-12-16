import { Module } from '@nestjs/common';
import { ConfigModule } from '@nestjs/config';
import { APP_GUARD } from '@nestjs/core';
import { JwtModule } from '@nestjs/jwt';
import { ThrottlerGuard, ThrottlerModule } from '@nestjs/throttler';
import { ScheduleModule } from '@nestjs/schedule';
import { PrismaModule } from './prisma/prisma.module';
import { AuthModule } from './auth/auth.module';
import { UsersModule } from './users/users.module';
import { RequestsModule } from './requests/requests.module';
import { ApprovalsModule } from './approvals/approvals.module';
import { AuthorizationsModule } from './authorizations/authorizations.module';
import { VerificationModule } from './verification/verification.module';
import { ClinicModule } from './clinic/clinic.module';
import { NotificationsModule } from './notifications/notifications.module';
import { AuditModule } from './audit/audit.module';
import { ReportsModule } from './reports/reports.module';
import { SettingsModule } from './settings/settings.module';
import { HealthModule } from './health/health.module';
import { JwtAuthGuard } from './common/guards/jwt-auth.guard';
import { RolesGuard } from './common/guards/roles.guard';
import { MailModule } from './mail/mail.module';
import { ExpiryModule } from './expiry/expiry.module';

@Module({
  imports: [
    ConfigModule.forRoot({ isGlobal: true }),
    JwtModule.register({}),
    ScheduleModule.forRoot(),
    ThrottlerModule.forRoot([
      {
        name: 'default',
        ttl: 60_000,
        limit: Number(process.env.RATE_LIMIT_DEFAULT ?? 200),
      },
      {
        name: 'auth',
        ttl: 60_000,
        limit: Number(process.env.RATE_LIMIT_AUTH ?? 10),
      },
      {
        name: 'verify',
        ttl: 60_000,
        limit: Number(process.env.RATE_LIMIT_VERIFY ?? 30),
      },
    ]),
    PrismaModule,
    MailModule,
    AuthModule,
    UsersModule,
    RequestsModule,
    ApprovalsModule,
    AuthorizationsModule,
    VerificationModule,
    ClinicModule,
    NotificationsModule,
    AuditModule,
    ReportsModule,
    SettingsModule,
    HealthModule,
    ExpiryModule,
  ],
  providers: [
    { provide: APP_GUARD, useClass: ThrottlerGuard },
    { provide: APP_GUARD, useClass: JwtAuthGuard },
    { provide: APP_GUARD, useClass: RolesGuard },
  ],
})
export class AppModule {}
