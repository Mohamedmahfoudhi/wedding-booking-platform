import {
  Controller,
  Get,
  Post,
  Patch,
  Body,
  Param,
  Query,
  UseGuards,
  HttpCode,
  HttpStatus,
  DefaultValuePipe,
  ParseIntPipe,
  NotFoundException,
  Delete,
  ParseUUIDPipe,
} from '@nestjs/common';
import { ApiTags, ApiOperation, ApiBearerAuth } from '@nestjs/swagger';
import { BookingsService } from './bookings.service';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User, UserRole } from '../../database/entities/user.entity';
import { BookingStatus, CancelledBy } from '../../database/entities/booking.entity';
import { CreateBookingDto } from './dto/create-booking.dto';
import { ProvidersService } from '../providers/providers.service';
import { PaymentsService } from '../payments/payments.service';
import { RecordPaymentDto } from '../payments/dto/record-payment.dto';
import { CreateManualBookingDto } from './dto/create-manual-booking.dto';

const MAX_PAGE_SIZE = 100;

function clampLimit(limit: number): number {
  return Math.min(Math.max(limit, 1), MAX_PAGE_SIZE);
}

@ApiTags('bookings')
@Controller('bookings')
@UseGuards(JwtAuthGuard)
@ApiBearerAuth()
export class BookingsController {
  constructor(private readonly bookingsService: BookingsService) {}

  @Post()
  @ApiOperation({ summary: 'Create a booking (Client)' })
  async create(
    @CurrentUser() user: User,
    @Body() createDto: CreateBookingDto,
  ) {
    const booking = await this.bookingsService.create(user.id, createDto);
    return {
      message: 'Booking created successfully',
      booking,
    };
  }

  @Get()
  @ApiOperation({ summary: 'Get my bookings (Client)' })
  async findMyBookings(
    @CurrentUser() user: User,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) rawLimit: number,
    @Query('status') status?: BookingStatus,
  ) {
    const limit = clampLimit(rawLimit);
    const { bookings, total } = await this.bookingsService.findByClient(
      user.id,
      page,
      limit,
      status,
    );

    return {
      bookings,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  @Get('stats')
  @ApiOperation({ summary: 'Booking counts for the current client' })
  async getMyStats(@CurrentUser() user: User) {
    const stats = await this.bookingsService.getClientStats(user.id);
    return { stats };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get booking details' })
  async findById(@CurrentUser() user: User, @Param('id') id: string) {
    const booking = await this.bookingsService.findById(id);
    // Only the booking's own client may read it here (404, not 403, so ids
    // of other people's bookings can't be probed).
    if (booking.clientId !== user.id) {
      throw new NotFoundException('Booking not found');
    }
    return { booking };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel booking (Client)' })
  async cancel(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    const booking = await this.bookingsService.cancel(
      id,
      user.id,
      CancelledBy.CLIENT,
      body.reason,
    );
    return {
      message: 'Booking cancelled successfully',
      booking,
    };
  }
}

@ApiTags('provider/bookings')
@Controller('provider/bookings')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PROVIDER)
@ApiBearerAuth()
export class ProviderBookingsController {
  constructor(
    private readonly bookingsService: BookingsService,
    private readonly providersService: ProvidersService,
    private readonly paymentsService: PaymentsService,
  ) {}

  private async getProviderId(userId: string): Promise<string> {
    const profile = await this.providersService.findByUserId(userId);
    return profile.id;
  }

  @Get()
  @ApiOperation({ summary: 'Get all bookings (Provider)' })
  async findAll(
    @CurrentUser() user: User,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(10), ParseIntPipe) rawLimit: number,
    @Query('status') status?: BookingStatus,
    @Query('search') search?: string,
  ) {
    const limit = clampLimit(rawLimit);
    const providerId = await this.getProviderId(user.id);
    const { bookings, total } = await this.bookingsService.findByProvider(
      providerId,
      page,
      limit,
      status,
      undefined,
      undefined,
      search,
    );

    return {
      bookings,
      meta: {
        page,
        limit,
        total,
        totalPages: Math.ceil(total / limit),
      },
    };
  }

  @Get('clients')
  @ApiOperation({ summary: 'My clients (registered and walk-in), from my bookings' })
  async getClients(@CurrentUser() user: User, @Query('search') search?: string) {
    const providerId = await this.getProviderId(user.id);
    return { clients: await this.bookingsService.getProviderClients(providerId, search) };
  }

  @Get('inbox')
  @ApiOperation({ summary: 'What needs attention: requests, balances due, this week, events to complete' })
  async getInbox(@CurrentUser() user: User) {
    const providerId = await this.getProviderId(user.id);
    return this.bookingsService.getProviderInbox(providerId);
  }

  @Get('stats')
  @ApiOperation({ summary: 'Get booking statistics' })
  async getStats(@CurrentUser() user: User) {
    const providerId = await this.getProviderId(user.id);
    const stats = await this.bookingsService.getProviderStats(providerId);
    return { stats };
  }

  @Get('calendar')
  @ApiOperation({ summary: 'Get calendar events' })
  async getCalendar(
    @CurrentUser() user: User,
    @Query('start') start: string,
    @Query('end') end: string,
  ) {
    const providerId = await this.getProviderId(user.id);
    const events = await this.bookingsService.getCalendarEvents(
      providerId,
      new Date(start),
      new Date(end),
    );
    return { events };
  }

  @Post()
  @ApiOperation({ summary: 'Create manual booking (SaaS)' })
  async createManual(
    @CurrentUser() user: User,
    @Body() createDto: CreateManualBookingDto,
  ) {
    const providerId = await this.getProviderId(user.id);
    const { initialPayment, ...bookingData } = createDto;
    const booking = await this.bookingsService.createManual(providerId, bookingData);

    // Money taken on the spot (typically the deposit) is recorded right away.
    if (initialPayment) {
      let summary;
      try {
        ({ summary } = await this.paymentsService.recordOfflinePayment(
          booking.id,
          providerId,
          user.id,
          initialPayment,
          { emailWalkInClient: false }, // included in the confirmation email below
        ));
      } catch (error) {
        // Don't leave a half-created booking behind: a retry would duplicate it.
        await this.bookingsService.discardManualBooking(booking.id, providerId);
        throw error;
      }
      Object.assign(booking, {
        amountPaid: summary.amountPaid,
        depositPaid: summary.depositPaid,
        fullyPaid: summary.fullyPaid,
      });
    }

    await this.bookingsService.emailWalkInConfirmation(booking.id);

    return {
      message: 'Booking created successfully',
      booking,
    };
  }

  @Get(':id/payments')
  @ApiOperation({ summary: 'Payments recorded on a booking, with balance' })
  async getPayments(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
  ) {
    const providerId = await this.getProviderId(user.id);
    return this.paymentsService.getProviderBookingPayments(id, providerId);
  }

  @Post(':id/payments')
  @ApiOperation({ summary: 'Record a payment received offline (cash, transfer, cheque, card terminal)' })
  async recordPayment(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Body() dto: RecordPaymentDto,
  ) {
    const providerId = await this.getProviderId(user.id);
    const result = await this.paymentsService.recordOfflinePayment(id, providerId, user.id, dto);
    return { message: 'Payment recorded', ...result };
  }

  @Get(':id/payments/:paymentId')
  @ApiOperation({ summary: 'One payment with its booking (receipt)' })
  async getPaymentReceipt(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    const providerId = await this.getProviderId(user.id);
    return this.paymentsService.getProviderPaymentReceipt(id, paymentId, providerId);
  }

  @Delete(':id/payments/:paymentId')
  @ApiOperation({ summary: 'Remove an offline payment recorded by mistake' })
  async removePayment(
    @CurrentUser() user: User,
    @Param('id', ParseUUIDPipe) id: string,
    @Param('paymentId', ParseUUIDPipe) paymentId: string,
  ) {
    const providerId = await this.getProviderId(user.id);
    const summary = await this.paymentsService.removeOfflinePayment(id, paymentId, providerId);
    return { message: 'Payment removed', summary };
  }

  @Get(':id')
  @ApiOperation({ summary: 'Get booking details' })
  async findById(@CurrentUser() user: User, @Param('id') id: string) {
    const providerId = await this.getProviderId(user.id);
    const booking = await this.bookingsService.findById(id);
    if (booking.providerId !== providerId) {
      throw new NotFoundException('Booking not found');
    }
    return { booking };
  }

  @Post(':id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel a confirmed or pending booking (Provider)' })
  async cancel(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    const providerId = await this.getProviderId(user.id);
    const booking = await this.bookingsService.cancel(
      id,
      providerId,
      CancelledBy.PROVIDER,
      body?.reason,
    );
    return {
      message: 'Booking cancelled',
      booking,
    };
  }

  @Post(':id/confirm')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Confirm booking' })
  async confirm(@CurrentUser() user: User, @Param('id') id: string) {
    const providerId = await this.getProviderId(user.id);
    const booking = await this.bookingsService.confirm(id, providerId);
    const declined = booking.declinedRequests ?? 0;
    return {
      message:
        declined > 0
          ? `Booking confirmed. ${declined} other request${declined > 1 ? 's' : ''} for that date ${declined > 1 ? 'were' : 'was'} declined automatically.`
          : 'Booking confirmed successfully',
      booking,
      declinedRequests: declined,
    };
  }

  @Post(':id/reject')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Reject booking' })
  async reject(
    @CurrentUser() user: User,
    @Param('id') id: string,
    @Body() body: { reason?: string },
  ) {
    const providerId = await this.getProviderId(user.id);
    const booking = await this.bookingsService.reject(id, providerId, body.reason);
    return {
      message: 'Booking rejected',
      booking,
    };
  }

  @Post(':id/complete')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark booking as completed' })
  async complete(@CurrentUser() user: User, @Param('id') id: string) {
    const providerId = await this.getProviderId(user.id);
    const booking = await this.bookingsService.complete(id, providerId);
    return {
      message: 'Booking marked as completed',
      booking,
    };
  }

  @Post(':id/no-show')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Mark booking as no-show' })
  async markNoShow(@CurrentUser() user: User, @Param('id') id: string) {
    const providerId = await this.getProviderId(user.id);
    const booking = await this.bookingsService.markNoShow(id, providerId);
    return {
      message: 'Booking marked as no-show',
      booking,
    };
  }
}
