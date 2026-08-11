import { IsString, IsOptional, IsUUID, IsObject } from 'class-validator';

export class CreateAuditDto {
  @IsOptional()
  @IsUUID()
  user_id?: string;

  @IsString()
  action: string;

  @IsString()
  entity: string;

  @IsOptional()
  @IsUUID()
  entity_id?: string;

  @IsOptional()
  @IsObject()
  old_values?: Record<string, any>;

  @IsOptional()
  @IsObject()
  new_values?: Record<string, any>;

  @IsOptional()
  @IsString()
  ip_address?: string;

  @IsOptional()
  @IsString()
  user_agent?: string;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}