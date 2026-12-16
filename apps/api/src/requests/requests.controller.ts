import { Body, Controller, Get, Param, Post, Query, NotFoundException } from '@nestjs/common';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { Roles } from '../common/decorators/roles.decorator';
import { CurrentUser, type AuthUser } from '../common/decorators/current-user.decorator';
import { RequestsService } from './requests.service';
import { CreateRequestDto, RequestFilterDto } from './dto/requests.dto';

@ApiTags('requests')
@ApiBearerAuth()
@Controller()
export class RequestsController {
  constructor(private readonly requests: RequestsService) {}

  @Post('requests')
  @ApiOperation({ summary: 'Submit a clinic access request (requester)' })
  create(@CurrentUser() user: AuthUser, @Body() dto: CreateRequestDto) {
    return this.requests.create(dto, user.id);
  }

  @Get('requests/my')
  @ApiOperation({ summary: 'List own requests (requester)' })
  mine(@CurrentUser() user: AuthUser, @Query() filter: RequestFilterDto) {
    return this.requests.listMine(user.id, {
      status: filter.status,
      page: filter.page ?? 1,
      limit: filter.limit ?? 10,
      search: filter.search,
    });
  }

  @Get('requests/my/dashboard')
  @ApiOperation({ summary: 'Requester dashboard summary' })
  dashboard(@CurrentUser() user: AuthUser) {
    return this.requests.getRequesterDashboard(user.id);
  }

  @Get('requests/:id')
  @ApiOperation({ summary: 'Request detail (owner, admin, or approver)' })
  async detail(@CurrentUser() user: AuthUser, @Param('id') id: string) {
    const request = await this.requests.getById(id);
    if (user.role === 'REQUESTER' && request.requesterId !== user.id) {
      // Not found rather than forbidden, to avoid leaking existence.
      throw new NotFoundException('Request not found');
    }
    return this.requests.mapRequest(request);
  }

  @Get('admin/requests')
  @Roles('ADMIN')
  @ApiOperation({ summary: 'All requests overview (admin, filterable, paginated)' })
  adminList(@Query() filter: RequestFilterDto) {
    return this.requests.listAll({
      status: filter.status,
      page: filter.page ?? 1,
      limit: filter.limit ?? 10,
      search: filter.search,
    });
  }
}
