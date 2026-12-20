import {
  IsEmail,
  IsOptional,
  IsString,
  MaxLength,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';
import { CreateBookingDto } from './create-booking.dto';
import { RecordPaymentDto } from '../../payments/dto/record-payment.dto';

/** A booking the provider enters themselves (walk-in or phone client). */
export class CreateManualBookingDto extends CreateBookingDto {
  @ApiProperty({ example: 'Sarah Ben Ali' })
  @IsString()
  @MaxLength(200)
  clientName: string;

  @ApiPropertyOptional()
  @IsEmail()
  @MaxLength(255)
  @IsOptional()
  clientEmail?: string;

  @ApiPropertyOptional({ example: '+216 20 000 000' })
  @IsString()
  @MaxLength(20)
  @IsOptional()
  clientPhone?: string;

  @ApiPropertyOptional({
    type: RecordPaymentDto,
    description: 'Money received when the booking is made (usually the deposit)',
  })
  @ValidateNested()
  @Type(() => RecordPaymentDto)
  @IsOptional()
  initialPayment?: RecordPaymentDto;
}
