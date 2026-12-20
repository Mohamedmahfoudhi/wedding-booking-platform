import {
  ArrayMaxSize,
  IsArray,
  IsBoolean,
  IsInt,
  IsOptional,
  IsUUID,
  Matches,
  Max,
  Min,
  ValidateNested,
} from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export class ScheduleDayDto {
  @ApiProperty({ minimum: 0, maximum: 6, description: '0 = Sunday … 6 = Saturday' })
  @IsInt()
  @Min(0)
  @Max(6)
  dayOfWeek: number;

  @ApiProperty({ example: '09:00' })
  @Matches(TIME, { message: 'startTime must be HH:mm' })
  startTime: string;

  @ApiProperty({ example: '23:00' })
  @Matches(TIME, { message: 'endTime must be HH:mm' })
  endTime: string;

  @ApiProperty()
  @IsBoolean()
  isAvailable: boolean;
}

export class WeeklyScheduleDto {
  @ApiProperty({ type: [ScheduleDayDto] })
  @IsArray()
  @ArrayMaxSize(7)
  @ValidateNested({ each: true })
  @Type(() => ScheduleDayDto)
  schedule: ScheduleDayDto[];

  @ApiPropertyOptional({ type: [String], description: 'Services to apply it to; all my services when omitted' })
  @IsArray()
  @IsUUID('all', { each: true })
  @IsOptional()
  serviceIds?: string[];
}
