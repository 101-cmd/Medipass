import { Body, Controller, Get, Patch } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { IsInt, IsOptional, IsString, MaxLength, Min, MinLength } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { Public } from '../auth/public.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { SettingsService } from './settings.service';
import { AuditService } from '../audit/audit.service';

export class UpdateSettingsDto {
  @IsOptional()
  @IsString()
  @MinLength(2)
  @MaxLength(100)
  organizationName?: string;

  @IsOptional()
  @Min(1)
  @IsInt()
  defaultValidityHours?: number;
}

@ApiTags('settings')
@ApiBearerAuth()
@Controller('settings')
export class SettingsController {
  constructor(
    private readonly settings: SettingsService,
    private readonly audit: AuditService,
  ) {}

  @Public()
  @Get('public')
  @ApiOperation({ summary: 'Public branding/config values used by the sign-in page and slips' })
  getPublic() {
    return this.settings.getPublic();
  }

  @Get()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Read system settings (admin)' })
  get() {
    return this.settings.getPublic();
  }

  @Patch()
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Update system settings (admin, audited)' })
  async update(@Body() dto: UpdateSettingsDto, @CurrentUser() user: AuthUser) {
    const before = await this.settings.getPublic();
    const after = await this.settings.update(dto, user.id);
    await this.audit.write({
      actorId: user.id,
      action: 'SETTINGS_UPDATED',
      entityType: 'SystemSetting',
      metadata: {
        before: { ...before },
        after: { ...after },
      },
    });
    return after;
  }
}
