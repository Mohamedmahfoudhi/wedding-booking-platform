import {
  IsString,
  IsNumber,
  IsOptional,
  IsUUID,
  IsDateString,
  IsArray,
  ArrayUnique,
  IsIn,
  MaxLength,
  Min,
} from 'class-validator';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

export const BOOKING_EVENT_TYPES = ['wedding', 'engagement', 'henna', 'other'] as const;

export class CreateBookingDto {
  @ApiProperty()
  @IsUUID()
  serviceId: string;

  @ApiPropertyOptional({ description: 'Deprecated: use packageIds' })
  @IsUUID()
  @IsOptional()
  packageId?: string;

  @ApiPropertyOptional({ type: [String], description: 'Add-on package ids' })
  @IsArray()
  @ArrayUnique()
  @IsUUID('all', { each: true })
  @IsOptional()
  packageIds?: string[];

  @ApiPropertyOptional()
  @IsUUID()
  @IsOptional()
  clientId?: string;

  @ApiProperty({ example: '2024-06-15' })
  @IsDateString()
  eventDate: string;

  @ApiPropertyOptional({ example: '14:00' })
  @IsString()
  @IsOptional()
  startTime?: string;

  @ApiPropertyOptional({ example: '22:00' })
  @IsString()
  @IsOptional()
  endTime?: string;

  @ApiPropertyOptional({ example: 200 })
  @IsNumber()
  @Min(1)
  @IsOptional()
  guestCount?: number;

  @ApiPropertyOptional({ enum: BOOKING_EVENT_TYPES })
  @IsIn(BOOKING_EVENT_TYPES)
  @IsOptional()
  eventType?: string;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(2000)
  @IsOptional()
  notes?: string;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  discount?: number;

  @ApiPropertyOptional({ description: 'Final total override (manual bookings only)' })
  @IsNumber()
  @Min(0)
  @IsOptional()
  total?: number;

  @ApiPropertyOptional()
  @IsNumber()
  @Min(0)
  @IsOptional()
  depositAmount?: number;
}
