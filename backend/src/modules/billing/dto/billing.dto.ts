import {
  IsBoolean,
  IsDateString,
  IsIn,
  IsInt,
  IsNumber,
  IsOptional,
  IsString,
  IsUUID,
  Max,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { MAX_FEATURED_WEEKS, SUBSCRIPTION_MONTH_OPTIONS } from '../billing.service';

export class RequestSubscriptionDto {
  @ApiProperty({ example: 'pro' })
  @IsString()
  @MaxLength(20)
  planCode: string;

  @ApiProperty({ enum: SUBSCRIPTION_MONTH_OPTIONS })
  @IsIn(SUBSCRIPTION_MONTH_OPTIONS)
  months: number;
}

export class RequestFeaturedDto {
  @ApiProperty()
  @IsUUID()
  serviceId: string;

  @ApiProperty({ example: '2027-01-04' })
  @IsDateString()
  startsOn: string;

  @ApiProperty({ minimum: 1, maximum: MAX_FEATURED_WEEKS })
  @IsInt()
  @Min(1)
  @Max(MAX_FEATURED_WEEKS)
  weeks: number;
}

export const INVOICE_PAYMENT_METHODS = ['bank_transfer', 'cash', 'cheque', 'card_terminal'] as const;

export class MarkInvoicePaidDto {
  @ApiProperty({ enum: INVOICE_PAYMENT_METHODS })
  @IsIn(INVOICE_PAYMENT_METHODS)
  method: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(100)
  @IsOptional()
  reference?: string;

  @ApiPropertyOptional({ example: '2026-12-20' })
  @IsDateString()
  @IsOptional()
  paidAt?: string;
}

export class UpdatePlanDto {
  @ApiPropertyOptional()
  @IsString()
  @MaxLength(60)
  @IsOptional()
  name?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(500)
  @IsOptional()
  description?: string;

  @ApiPropertyOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @IsOptional()
  priceMonthly?: number;

  @ApiPropertyOptional({ nullable: true, description: 'null = unlimited' })
  @IsInt()
  @Min(1)
  @IsOptional()
  maxServices?: number | null;

  @ApiPropertyOptional({ nullable: true, description: 'null = unlimited' })
  @IsInt()
  @Min(1)
  @IsOptional()
  maxPhotosPerService?: number | null;

  @ApiPropertyOptional()
  @IsInt()
  @Min(0)
  @Max(10)
  @IsOptional()
  searchBoost?: number;

  @ApiPropertyOptional()
  @IsBoolean()
  @IsOptional()
  isActive?: boolean;
}

export class UpdateBillingSettingsDto {
  @ApiPropertyOptional()
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0)
  @IsOptional()
  featuredWeeklyPrice?: number;

  @ApiPropertyOptional()
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  featuredSlots?: number;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  paymentInstructions?: string;
}
