import { PartialType } from '@nestjs/swagger';
import { CreateProviderDto } from './create-provider.dto';
import { IsString, IsOptional, IsInt, Min, Max, IsIn, MaxLength } from 'class-validator';
import { ApiPropertyOptional } from '@nestjs/swagger';

export class UpdateProviderDto extends PartialType(CreateProviderDto) {
  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  logo?: string;

  @ApiPropertyOptional()
  @IsString()
  @IsOptional()
  coverImage?: string;

  @ApiPropertyOptional({
    description: 'Max confirmed events per day across all services; null for no limit',
    nullable: true,
  })
  @IsInt()
  @Min(1)
  @Max(50)
  @IsOptional()
  maxEventsPerDay?: number | null;

  @ApiPropertyOptional({ enum: ['flexible', 'moderate', 'strict'] })
  @IsIn(['flexible', 'moderate', 'strict'])
  @IsOptional()
  cancellationPolicy?: string;

  @ApiPropertyOptional({ example: 'https://instagram.com/mystudio' })
  @IsString()
  @MaxLength(255)
  @IsOptional()
  instagram?: string;

  @ApiPropertyOptional({ example: 'https://facebook.com/mystudio' })
  @IsString()
  @MaxLength(255)
  @IsOptional()
  facebook?: string;
}
