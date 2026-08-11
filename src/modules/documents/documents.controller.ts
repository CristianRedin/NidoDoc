import {
  Controller,
  Get,
  Post,
  Put,
  Delete,
  Body,
  Param,
  Query,
  UseInterceptors,
  UploadedFile,
  ParseFilePipe,
  MaxFileSizeValidator,
  FileTypeValidator,
  UseGuards,
  Req,
  Res,
  Patch,
  BadRequestException,
} from '@nestjs/common';
import { FileInterceptor } from '@nestjs/platform-express';
import type { Response } from 'express';
import { diskStorage } from 'multer';
import { extname } from 'path';
import { DocumentsService } from './documents.service';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { SearchDocumentDto } from './dto/search-document.dto';
import { JwtAuthGuard } from '../auth/guards/jwt-auth.guard';

type MulterFile = Express.Multer.File;

@Controller('documents')
@UseGuards(JwtAuthGuard)
export class DocumentsController {
  constructor(private readonly documentsService: DocumentsService) {}

  @Post()
  @UseInterceptors(
    FileInterceptor('file', {
      storage: diskStorage({
        destination: './uploads',
        filename: (req, file, callback) => {
          const uniqueSuffix = Date.now() + '-' + Math.round(Math.random() * 1e9);
          const ext = extname(file.originalname);
          callback(null, `${file.fieldname}-${uniqueSuffix}${ext}`);
        },
      }),
      fileFilter: (req, file, callback) => {
        const allowedMimes = [
          'application/pdf',
          'application/msword',
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
          'application/vnd.ms-excel',
          'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
          'image/jpeg',
          'image/png',
          'image/gif',
          'text/plain',
        ];
        if (allowedMimes.includes(file.mimetype)) {
          callback(null, true);
        } else {
          callback(
            new BadRequestException(
              `Tipo de archivo no permitido. Permitidos: ${allowedMimes.join(', ')}`,
            ),
            false,
          );
        }
      },
    }),
  )
  async create(
    @Body() createDocumentDto: CreateDocumentDto,
    @UploadedFile(
      new ParseFilePipe({
        validators: [
          new MaxFileSizeValidator({ maxSize: 10 * 1024 * 1024 }),
        ],
        fileIsRequired: true,
      }),
    )
    file: MulterFile,
    @Req() req,
  ) {
    return this.documentsService.create(
      createDocumentDto,
      file,
      req.user.id,
      req,
    );
  }

  @Get()
  findAll(@Query() searchDto: SearchDocumentDto) {
    return this.documentsService.findAll(searchDto);
  }

  @Get('stats')
  getStats() {
    return this.documentsService.getStats();
  }

  @Get('recent')
  getRecent(@Query('limit') limit: number = 10) {
    return this.documentsService.getRecentlyUploaded(limit);
  }

  @Get(':id')
  findOne(@Param('id') id: string) {
    return this.documentsService.findOne(id);
  }

  @Put(':id')
  async update(
    @Param('id') id: string,
    @Body() updateDocumentDto: UpdateDocumentDto,
    @Req() req,
  ) {
    return this.documentsService.update(
      id,
      updateDocumentDto,
      req.user.id,
      req,
    );
  }

  @Patch(':id/restore')
  async restore(@Param('id') id: string, @Req() req) {
    return this.documentsService.restore(
      id,
      req.user.id,
      req,
    );
  }

  @Delete(':id')
  async remove(@Param('id') id: string, @Req() req) {
    return this.documentsService.remove(
      id,
      req.user.id,
      req,
    );
  }

  @Get(':id/download')
  async download(@Param('id') id: string, @Req() req, @Res() res: Response) {
    const { file, fileName, mimeType } = await this.documentsService.download(
      id,
      req.user.id,
      req,
    );
    res.set({
      'Content-Type': mimeType || 'application/octet-stream',
      'Content-Disposition': `attachment; filename="${fileName}"`,
    });
    res.send(file);
  }
}