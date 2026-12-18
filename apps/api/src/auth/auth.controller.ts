import {
  Body,
  Controller,
  Get,
  HttpCode,
  Param,
  Post,
  Req,
  Res,
} from '@nestjs/common';
import { ApiOperation, ApiTags } from '@nestjs/swagger';
import { Throttle } from '@nestjs/throttler';
import type { Request, Response } from 'express';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RegisterDto } from './dto/register.dto';
import { ForgotPasswordDto } from './dto/forgot-password.dto';
import { ResetPasswordDto } from './dto/reset-password.dto';
import { Public } from './public.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';

@ApiTags('auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Throttle({ auth: { ttl: 60_000, limit: Number(process.env.RATE_LIMIT_AUTH ?? 10) } })
  @Post('register')
  @ApiOperation({ summary: 'Self-register a new account (active immediately if pre-authorized, otherwise awaiting admin approval)' })
  register(@Body() dto: RegisterDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.register(dto, req, res);
  }

  @Public()
  @Throttle({ auth: { ttl: 60_000, limit: Number(process.env.RATE_LIMIT_AUTH ?? 10) } })
  @Post('login')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign in with email and password' })
  login(@Body() dto: LoginDto, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.login(dto, req, res);
  }

  @Post('logout')
  @HttpCode(200)
  @ApiOperation({ summary: 'Sign out and clear session cookies' })
  logout(@CurrentUser() user: AuthUser, @Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.logout(user?.id, req, res);
  }

  @Public()
  @Throttle({ auth: { ttl: 60_000, limit: Number(process.env.RATE_LIMIT_AUTH ?? 10) } })
  @Post('refresh')
  @HttpCode(200)
  @ApiOperation({ summary: 'Rotate the session using the refresh cookie' })
  refresh(@Req() req: Request, @Res({ passthrough: true }) res: Response) {
    return this.auth.refresh(req, res);
  }

  @Get('me')
  @ApiOperation({ summary: 'Current authenticated user' })
  me(@CurrentUser() user: AuthUser) {
    return { user };
  }

  @Public()
  @Throttle({ auth: { ttl: 60_000, limit: Number(process.env.RATE_LIMIT_AUTH ?? 5) } })
  @Post('forgot-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Request a password reset link (no user enumeration)' })
  forgotPassword(@Body() dto: ForgotPasswordDto, @Req() req: Request) {
    return this.auth.forgotPassword(dto.email, req);
  }

  @Public()
  @Throttle({ auth: { ttl: 60_000, limit: Number(process.env.RATE_LIMIT_AUTH ?? 10) } })
  @Post('reset-password')
  @HttpCode(200)
  @ApiOperation({ summary: 'Set a new password using a one-time token (also used for account activation)' })
  resetPassword(@Body() dto: ResetPasswordDto, @Req() req: Request) {
    return this.auth.resetPassword(dto, req);
  }

  @Get('activation/:token')
  @Public()
  @ApiOperation({ summary: 'Check whether an activation token is valid (used by the activation page)' })
  async checkActivationToken(@Param('token') token: string) {
    return this.auth.checkActivation(token);
  }
}
