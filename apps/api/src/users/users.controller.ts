import {
  Body,
  Controller,
  Delete,
  Get,
  Param,
  ParseIntPipe,
  Patch,
  Post,
  Query,
  Req,
} from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import type { Request } from 'express';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { UsersService } from './users.service';
import {
  AddAllowedEmailsDto,
  AdminCreateUserDto,
  AdminUpdateUserDto,
  ChangePasswordDto,
  UpdateProfileDto,
} from './dto/users.dto';
import { AuthService } from '../auth/auth.service';

@ApiTags('users')
@ApiBearerAuth()
@Controller()
export class UsersController {
  constructor(
    private readonly users: UsersService,
    private readonly auth: AuthService,
  ) {}

  // ------------------------------------------------------------- own profile

  @Get('users/me')
  @ApiOperation({ summary: 'Own profile' })
  me(@CurrentUser() user: AuthUser) {
    return this.users.getProfile(user.id);
  }

  @Patch('users/me')
  @ApiOperation({ summary: 'Update safe profile fields' })
  updateMe(@CurrentUser() user: AuthUser, @Body() dto: UpdateProfileDto) {
    return this.users.updateProfile(user.id, dto, user);
  }

  @Post('users/me/change-password')
  @ApiOperation({ summary: 'Change own password' })
  changePassword(
    @CurrentUser() user: AuthUser,
    @Body() dto: ChangePasswordDto,
    @Req() req: Request,
  ) {
    return this.auth.changePassword(
      user.id,
      { currentPassword: dto.currentPassword, newPassword: dto.newPassword },
      req,
    );
  }

  // -------------------------------------------------------------- admin area

  @Get('admin/users')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'List users (admin, paginated, filterable)' })
  listUsers(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('search') search?: string,
    @Query('role') role?: string,
    @Query('status') status?: string,
  ) {
    return this.users.listUsers(page, limit, search, role, status);
  }

  @Post('admin/users')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Create a user and send the activation email (admin)' })
  createUser(@CurrentUser() actor: AuthUser, @Body() dto: AdminCreateUserDto) {
    return this.users.createUser(dto, actor);
  }

  @Get('admin/users/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'User detail (admin)' })
  getUser(@Param('id') id: string) {
    return this.users.getUser(id);
  }

  @Patch('admin/users/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Manage user fields, role and status (admin, audited)' })
  updateUser(@CurrentUser() actor: AuthUser, @Param('id') id: string, @Body() dto: AdminUpdateUserDto) {
    return this.users.updateUser(id, dto, actor);
  }

  @Post('admin/users/:id/resend-activation')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Re-issue an activation link for an unactivated user (admin)' })
  resendActivation(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.users.resendActivation(id, actor);
  }

  @Delete('admin/users/:id/reject')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Reject and delete a pending-approval user registration (admin)' })
  rejectPendingUser(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.users.rejectPendingUser(id, actor);
  }

  // ------------------------------------------------------- allowlist (admin)

  @Get('admin/allowlist')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'List authorized emails for self-registration (admin)' })
  listAllowlist(
    @Query('page', new ParseIntPipe({ optional: true })) page = 1,
    @Query('limit', new ParseIntPipe({ optional: true })) limit = 20,
    @Query('search') search?: string,
    @Query('status') status?: string,
  ) {
    return this.users.listAllowlist(page, limit, search, status);
  }

  @Post('admin/allowlist')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Add email(s) to the authorized list; approves matching pending registrations' })
  addAllowedEmails(@CurrentUser() actor: AuthUser, @Body() dto: AddAllowedEmailsDto) {
    return this.users.addAllowedEmails(dto, actor);
  }

  @Delete('admin/allowlist/:id')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'Remove an unclaimed email from the authorized list (admin)' })
  removeAllowedEmail(@CurrentUser() actor: AuthUser, @Param('id') id: string) {
    return this.users.removeAllowedEmail(id, actor);
  }
}
