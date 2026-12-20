import { IsBoolean, IsOptional, IsString, MaxLength, ValidateNested } from 'class-validator';
import { Type } from 'class-transformer';
import { ApiProperty, ApiPropertyOptional } from '@nestjs/swagger';

/** What an admin checked (offline: in person, by phone or messages) before verifying. */
export class VerificationChecklistDto {
  @ApiProperty() @IsBoolean() identity: boolean;
  @ApiProperty() @IsBoolean() businessRegistration: boolean;
  @ApiProperty() @IsBoolean() portfolio: boolean;
  @ApiProperty() @IsBoolean() phone: boolean;
}

export class VerifyProviderDto {
  @ApiProperty()
  @IsBoolean()
  verified: boolean;

  @ApiPropertyOptional({ type: VerificationChecklistDto })
  @ValidateNested()
  @Type(() => VerificationChecklistDto)
  @IsOptional()
  checklist?: VerificationChecklistDto;

  @ApiPropertyOptional()
  @IsString()
  @MaxLength(1000)
  @IsOptional()
  note?: string;
}
