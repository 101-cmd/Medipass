import { Body, Controller, Post } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiProperty, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import { IsString, Length } from 'class-validator';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { VerificationService } from './verification.service';

export class VerifyDto {
  @ApiProperty({
    description:
      'The scanned QR payload (verification URL or raw token) or the manually typed short code',
  })
  @IsString()
  @Length(4, 500)
  code!: string;
}

@ApiTags('verification')
@ApiBearerAuth()
@Controller('verification')
@Roles('CLINIC', 'ADMIN')
export class VerificationController {
  constructor(private readonly verification: VerificationService) {}

  @Post('verify')
  @Throttle({ verify: { ttl: 60_000, limit: Number(process.env.RATE_LIMIT_VERIFY ?? 30) } })
  @ApiOperation({
    summary: 'Verify a QR code or short code (clinic). Safe, non-revealing outcomes.',
  })
  verify(@CurrentUser() user: AuthUser, @Body() dto: VerifyDto) {
    return this.verification.verify(dto.code, user);
  }
}
