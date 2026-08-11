import { 
  IsString, 
  IsOptional, 
  IsUUID, 
  IsNotEmpty, 
  MaxLength,
  IsDate,
  IsArray,
  IsObject,
} from 'class-validator';
import { Type } from 'class-transformer';

export class CreateDocumentDto {
  @IsString()
  @IsNotEmpty()
  @MaxLength(500)
  title: string;

  @IsOptional()
  @IsString()
  description?: string;

  @IsOptional()
  @IsUUID()
  category_id?: string;

  @IsOptional()
  @IsUUID()
  department_id?: string;

  @IsOptional()
  @IsArray()
  @IsUUID(undefined, { each: true })
  tags?: string[];

  @IsOptional()
  @IsDate()
  @Type(() => Date)
  document_date?: Date;

  @IsOptional()
  @IsObject()
  metadata?: Record<string, any>;
}