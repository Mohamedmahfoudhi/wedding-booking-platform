import {
  IsDateString,
  IsIn,
  IsNumber,
  IsOptional,
  IsString,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import {
  OFFLINE_PAYMENT_METHODS,
  PaymentMethod,
} from '../../../database/entities/payment.entity';

/** A payment the provider received outside the platform. */
export class RecordPaymentDto {
  @ApiProperty({ example: 500, description: 'Amount in TND (up to 3 decimals)' })
  @IsNumber({ maxDecimalPlaces: 3 })
  @Min(0.001)
  amount: number;

  @ApiProperty({ enum: OFFLINE_PAYMENT_METHODS })
  @IsIn(OFFLINE_PAYMENT_METHODS)
  method: PaymentMethod;

  @ApiPropertyOptional({ example: '2026-12-20', description: 'Defaults to today' })
  @IsDateString()
  @IsOptional()
  paidAt?: string;

  @ApiPropertyOptional({ description: 'Cheque number, transfer reference...' })
  @IsString()
  @MaxLength(100)
  @IsOptional()
  reference?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(500)
  @IsOptional()
  note?: string;
}
