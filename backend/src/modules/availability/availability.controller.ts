import {
  BadRequestException,
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseGuards,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { AvailabilityService } from './availability.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { Public } from '../../common/decorators/public.decorator';
import { User, UserRole } from '../../database/entities/user.entity';
import { ProvidersService } from '../providers/providers.service';
import { WeeklyScheduleDto } from './dto/weekly-schedule.dto';

@ApiTags('availability')
@Controller('services/:serviceId/availability')
export class AvailabilityController {
  constructor(private readonly availabilityService: AvailabilityService) {}

  @Public()
  @Get()
  @ApiOperation({ summary: 'Get service availability schedule' })
  async getSchedule(@Param('serviceId') serviceId: string) {
    const schedule = await this.availabilityService.getWeeklySchedule(serviceId);
    return { schedule };
  }

  @Public()
  @Get('dates')
  @ApiOperation({ summary: 'Get available dates for a month' })
  async getAvailableDates(
    @Param('serviceId') serviceId: string,
    @Query('month') month: number,
    @Query('year') year: number,
  ) {
    const dates = await this.availabilityService.getAvailableDates(
      serviceId,
      month,
      year,
    );
    return { dates };
  }

  @Public()
  @Get('times')
  @ApiOperation({ summary: 'Get available time slots for a date' })
  async getAvailableTimeSlots(
    @Param('serviceId') serviceId: string,
    @Query('date') date: string,
  ) {
    const slots = await this.availabilityService.getAvailableTimeSlots(
      serviceId,
      new Date(date),
    );
    return { slots };
  }

  @Public()
  @Get('check')
  @ApiOperation({ summary: 'Check if specific date/time is available' })
  async checkAvailability(
    @Param('serviceId') serviceId: string,
    @Query('date') date: string,
    @Query('startTime') startTime?: string,
    @Query('endTime') endTime?: string,
  ) {
    const available = await this.availabilityService.checkAvailability(
      serviceId,
      new Date(date),
      startTime,
      endTime,
    );
    return { available };
  }

  @Public()
  @Get('blocked-dates')
  @ApiOperation({ summary: 'Get blocked dates for a service (public)' })
  async getPublicBlockedDates(
    @Param('serviceId') serviceId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    const blockedDates = await this.availabilityService.getBlockedDates(
      serviceId,
      start ? new Date(start) : undefined,
      end ? new Date(end) : undefined,
    );
    return { blockedDates };
  }
}

@ApiTags('provider/availability')
@Controller('provider/services/:serviceId/availability')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PROVIDER)
@ApiBearerAuth()
export class ProviderAvailabilityController {
  constructor(
    private readonly availabilityService: AvailabilityService,
    private readonly providersService: ProvidersService,
  ) {}

  /** Every route here acts on one service: it must be the caller's. */
  private async ownService(user: User, serviceId: string): Promise<void> {
    const profile = await this.providersService.findByUserId(user.id);
    await this.availabilityService.assertServiceOwner(serviceId, profile.id);
  }

  @Get()
  @ApiOperation({ summary: 'Get service availability settings' })
  async getSchedule(@CurrentUser() user: User, @Param('serviceId') serviceId: string) {
    await this.ownService(user, serviceId);
    const schedule = await this.availabilityService.getWeeklySchedule(serviceId);
    return { schedule };
  }

  @Put()
  @ApiOperation({ summary: 'Set weekly schedule' })
  async setSchedule(
    @CurrentUser() user: User,
    @Param('serviceId') serviceId: string,
    @Body() body: WeeklyScheduleDto,
  ) {
    await this.ownService(user, serviceId);
    const schedule = await this.availabilityService.setWeeklySchedule(serviceId, body.schedule);
    return {
      message: 'Schedule updated successfully',
      schedule,
    };
  }

  @Get('blocked-dates')
  @ApiOperation({ summary: 'Get blocked dates' })
  async getBlockedDates(
    @CurrentUser() user: User,
    @Param('serviceId') serviceId: string,
    @Query('start') start?: string,
    @Query('end') end?: string,
  ) {
    await this.ownService(user, serviceId);
    const blockedDates = await this.availabilityService.getBlockedDates(
      serviceId,
      start ? new Date(start) : undefined,
      end ? new Date(end) : undefined,
    );
    return { blockedDates };
  }

  @Post('blocked-dates')
  @ApiOperation({ summary: 'Block dates' })
  async blockDates(
    @CurrentUser() user: User,
    @Param('serviceId') serviceId: string,
    @Body() body: { dates: { date: string; reason?: string }[] },
  ) {
    await this.ownService(user, serviceId);
    const blockedDates = await this.availabilityService.blockDates(
      serviceId,
      body.dates.map((d) => ({ date: new Date(d.date), reason: d.reason })),
    );
    return {
      message: 'Dates blocked successfully',
      blockedDates,
    };
  }

  @Delete('blocked-dates/:blockedDateId')
  @ApiOperation({ summary: 'Unblock a date' })
  async unblockDate(
    @CurrentUser() user: User,
    @Param('serviceId') serviceId: string,
    @Param('blockedDateId') blockedDateId: string,
  ) {
    await this.ownService(user, serviceId);
    await this.availabilityService.unblockDate(serviceId, blockedDateId);
    return { message: 'Date unblocked successfully' };
  }
}

@ApiTags('provider/availability')
@Controller('provider/availability')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PROVIDER)
@ApiBearerAuth()
export class ProviderScheduleController {
  constructor(
    private readonly availabilityService: AvailabilityService,
    private readonly providersService: ProvidersService,
  ) {}

  private async providerId(user: User): Promise<string> {
    return (await this.providersService.findByUserId(user.id)).id;
  }

  @Get('schedule')
  @ApiOperation({ summary: 'Weekly schedule of each of my services' })
  async getSchedules(@CurrentUser() user: User) {
    return { services: await this.availabilityService.getProviderSchedules(await this.providerId(user)) };
  }

  @Put('schedule')
  @ApiOperation({ summary: 'Apply one weekly schedule to my services (all of them by default)' })
  async setSchedule(@CurrentUser() user: User, @Body() body: WeeklyScheduleDto) {
    const updated = await this.availabilityService.setProviderSchedule(
      await this.providerId(user),
      body.schedule,
      body.serviceIds,
    );
    return { message: `Schedule applied to ${updated} service${updated > 1 ? 's' : ''}`, updated };
  }

  @Get('calendar')
  @ApiOperation({ summary: 'Bookings (confirmed and pending) and blocked dates for a period' })
  async getCalendar(
    @CurrentUser() user: User,
    @Query('start') start: string,
    @Query('end') end: string,
  ) {
    if (!start || !end) throw new BadRequestException('start and end are required');
    return this.availabilityService.getProviderCalendar(await this.providerId(user), start, end);
  }
}
