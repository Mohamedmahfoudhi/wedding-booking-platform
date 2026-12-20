import {
  UseInterceptors,
  Body,
  Controller,
  DefaultValuePipe,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  ParseIntPipe,
  ParseUUIDPipe,
  Patch,
  Post,
  Query,
  UseGuards,
} from '@nestjs/common';
import { AdminAuditInterceptor } from '../audit/admin-audit.interceptor';
import { ApiBearerAuth, ApiOperation, ApiTags } from '@nestjs/swagger';
import { JwtAuthGuard } from '../../common/guards/jwt-auth.guard';
import { RolesGuard } from '../../common/guards/roles.guard';
import { Roles } from '../../common/decorators/roles.decorator';
import { CurrentUser } from '../../common/decorators/current-user.decorator';
import { User, UserRole } from '../../database/entities/user.entity';
import { InvoiceStatus } from '../../database/entities/vendor-invoice.entity';
import { ProvidersService } from '../providers/providers.service';
import { BillingService } from './billing.service';
import {
  MarkInvoicePaidDto,
  RequestFeaturedDto,
  RequestSubscriptionDto,
  UpdateBillingSettingsDto,
  UpdatePlanDto,
} from './dto/billing.dto';

@ApiTags('provider/billing')
@Controller('provider/billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.PROVIDER)
@ApiBearerAuth()
export class ProviderBillingController {
  constructor(
    private readonly billingService: BillingService,
    private readonly providersService: ProvidersService,
  ) {}

  private async providerId(user: User): Promise<string> {
    return (await this.providersService.findByUserId(user.id)).id;
  }

  @Get()
  @ApiOperation({ summary: 'Current plan, usage, available plans and invoices' })
  async overview(@CurrentUser() user: User) {
    return this.billingService.getProviderOverview(await this.providerId(user));
  }

  @Post('subscription')
  @ApiOperation({ summary: 'Request a plan: creates an invoice to pay offline' })
  async requestSubscription(@CurrentUser() user: User, @Body() dto: RequestSubscriptionDto) {
    const invoice = await this.billingService.requestSubscription(
      await this.providerId(user),
      dto.planCode,
      dto.months,
    );
    return { message: 'Invoice created', invoice };
  }

  @Post('featured')
  @ApiOperation({ summary: 'Request a featured placement: creates an invoice to pay offline' })
  async requestFeatured(@CurrentUser() user: User, @Body() dto: RequestFeaturedDto) {
    const invoice = await this.billingService.requestFeatured(
      await this.providerId(user),
      dto.serviceId,
      dto.startsOn,
      dto.weeks,
    );
    return { message: 'Invoice created', invoice };
  }

  @Post('invoices/:id/cancel')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Cancel one of my unpaid invoices' })
  async cancelInvoice(@CurrentUser() user: User, @Param('id', ParseUUIDPipe) id: string) {
    const invoice = await this.billingService.cancelInvoice(id, await this.providerId(user));
    return { message: 'Invoice cancelled', invoice };
  }
}

@ApiTags('admin/billing')
@Controller('admin/billing')
@UseGuards(JwtAuthGuard, RolesGuard)
@Roles(UserRole.ADMIN)
@ApiBearerAuth()
@UseInterceptors(AdminAuditInterceptor)
export class AdminBillingController {
  constructor(private readonly billingService: BillingService) {}

  @Get('summary')
  @ApiOperation({ summary: 'Subscription revenue this month, pending invoices, active plans' })
  summary() {
    return this.billingService.getAdminSummary();
  }

  @Get('plans')
  async plans() {
    return { plans: await this.billingService.listPlans() };
  }

  @Patch('plans/:code')
  async updatePlan(@Param('code') code: string, @Body() dto: UpdatePlanDto) {
    return { plan: await this.billingService.updatePlan(code, dto) };
  }

  @Get('settings')
  async settings() {
    return { settings: await this.billingService.getSettings() };
  }

  @Patch('settings')
  async updateSettings(@Body() dto: UpdateBillingSettingsDto) {
    return { settings: await this.billingService.updateSettings(dto) };
  }

  @Get('invoices')
  async invoices(
    @Query('status') status: InvoiceStatus | undefined,
    @Query('page', new DefaultValuePipe(1), ParseIntPipe) page: number,
    @Query('limit', new DefaultValuePipe(20), ParseIntPipe) limit: number,
  ) {
    const safeLimit = Math.min(Math.max(limit, 1), 100);
    const { invoices, total } = await this.billingService.listInvoices(status, page, safeLimit);
    return {
      invoices,
      meta: { page, limit: safeLimit, total, totalPages: Math.ceil(total / safeLimit) },
    };
  }

  @Post('invoices/:id/mark-paid')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Record the vendor’s payment and activate what they bought' })
  async markPaid(@Param('id', ParseUUIDPipe) id: string, @Body() dto: MarkInvoicePaidDto) {
    const invoice = await this.billingService.markInvoicePaid(id, dto);
    return { message: 'Invoice marked as paid', invoice };
  }

  @Post('invoices/:id/cancel')
  @HttpCode(HttpStatus.OK)
  async cancelInvoice(@Param('id', ParseUUIDPipe) id: string) {
    const invoice = await this.billingService.cancelInvoice(id);
    return { message: 'Invoice cancelled', invoice };
  }

  @Post('run-daily')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Run the nightly billing job now (expiries, reminders, placements)' })
  runDaily() {
    return this.billingService.runDailyMaintenance();
  }
}
