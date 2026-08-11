import {
  Injectable,
  NotFoundException,
  BadRequestException,
  ConflictException,
} from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import * as fs from 'fs/promises';
import { Request } from 'express';
import { Document } from './document.entity';
import { CreateDocumentDto } from './dto/create-document.dto';
import { UpdateDocumentDto } from './dto/update-document.dto';
import { SearchDocumentDto } from './dto/search-document.dto';
import { AuditService } from '../audit/audit.service';

type MulterFile = Express.Multer.File;

@Injectable()
export class DocumentsService {
  constructor(
    @InjectRepository(Document)
    private documentRepository: Repository<Document>,
    private auditService: AuditService,
  ) {}

  async create(
    createDocumentDto: CreateDocumentDto,
    file: MulterFile,
    userId: string,
    request?: Request,
  ): Promise<Document> {
    const document = this.documentRepository.create({
      ...createDocumentDto,
      file_path: file.path,
      file_name: file.originalname,
      file_size: file.size,
      mime_type: file.mimetype,
      uploadedBy: { id: userId } as any,
      document_date: createDocumentDto.document_date || new Date(),
    });

    const savedDocument = await this.documentRepository.save(document);

    // Registrar en auditoría
    await this.auditService.logDocumentUpload(
      userId,
      savedDocument.id,
      {
        title: savedDocument.title,
        file_name: savedDocument.file_name,
        file_size: savedDocument.file_size,
        mime_type: savedDocument.mime_type,
      },
      request,
    );

    return savedDocument;
  }

  async findAll(searchDto: SearchDocumentDto) {
    const {
      search,
      category_id,
      department_id,
      status = 'active',
      from_date,
      to_date,
      tags,
      page = 1,
      limit = 10,
      sort_by = 'created_at',
      sort_order = 'DESC',
    } = searchDto;

    const queryBuilder = this.documentRepository
      .createQueryBuilder('document')
      .leftJoinAndSelect('document.category', 'category')
      .leftJoinAndSelect('document.department', 'department')
      .leftJoinAndSelect('document.uploadedBy', 'uploadedBy');

    if (search) {
      queryBuilder.andWhere(
        '(document.title ILIKE :search OR document.description ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (category_id) {
      queryBuilder.andWhere('document.category_id = :category_id', { category_id });
    }

    if (department_id) {
      queryBuilder.andWhere('document.department_id = :department_id', { department_id });
    }

    if (status) {
      queryBuilder.andWhere('document.status = :status', { status });
    }

    if (from_date && to_date) {
      queryBuilder.andWhere(
        'document.document_date BETWEEN :from_date AND :to_date',
        { from_date, to_date },
      );
    } else if (from_date) {
      queryBuilder.andWhere('document.document_date >= :from_date', { from_date });
    } else if (to_date) {
      queryBuilder.andWhere('document.document_date <= :to_date', { to_date });
    }

    if (tags && tags.length > 0) {
      queryBuilder.andWhere('document.tags && ARRAY[:...tags]', { tags });
    }

    queryBuilder.orderBy(`document.${sort_by}`, sort_order);

    const [items, total] = await queryBuilder
      .skip((page - 1) * limit)
      .take(limit)
      .getManyAndCount();

    return {
      items,
      total,
      page,
      totalPages: Math.ceil(total / limit),
      limit,
      sort_by,
      sort_order,
    };
  }

  async findOne(id: string): Promise<Document> {
    const document = await this.documentRepository.findOne({
      where: { id },
      relations: {
        category: true,
        department: true,
        uploadedBy: true,
      },
    });

    if (!document) {
      throw new NotFoundException(`Documento con ID ${id} no encontrado`);
    }

    return document;
  }

  async update(
    id: string,
    updateDocumentDto: UpdateDocumentDto,
    userId: string,
    request?: Request,
  ): Promise<Document> {
    const document = await this.findOne(id);

    if (document.status === 'deleted') {
      throw new ConflictException('No se puede actualizar un documento eliminado');
    }

    const oldValues = { ...document };
    Object.assign(document, updateDocumentDto);
    const updatedDocument = await this.documentRepository.save(document);

    // Registrar en auditoría
    await this.auditService.logDocumentUpdate(
      userId,
      id,
      {
        title: oldValues.title,
        description: oldValues.description,
        category_id: oldValues.category?.id,
        department_id: oldValues.department?.id,
        tags: oldValues.tags,
        document_date: oldValues.document_date,
      },
      {
        title: updatedDocument.title,
        description: updatedDocument.description,
        category_id: updatedDocument.category?.id,
        department_id: updatedDocument.department?.id,
        tags: updatedDocument.tags,
        document_date: updatedDocument.document_date,
      },
      request,
    );

    return updatedDocument;
  }

  async remove(id: string, userId: string, request?: Request): Promise<{ message: string }> {
    const document = await this.findOne(id);

    if (document.status === 'deleted') {
      throw new ConflictException('El documento ya está eliminado');
    }

    document.status = 'deleted';
    await this.documentRepository.save(document);

    // Registrar en auditoría
    await this.auditService.logDocumentDelete(
      userId,
      id,
      {
        title: document.title,
        file_name: document.file_name,
        file_path: document.file_path,
        file_size: document.file_size,
      },
      request,
    );

    try {
      await fs.unlink(document.file_path);
    } catch (error) {
      // Ignorar si el archivo no existe
    }

    return { message: 'Documento eliminado exitosamente' };
  }

  async restore(id: string, userId: string, request?: Request): Promise<Document> {
    const document = await this.findOne(id);

    if (document.status !== 'deleted') {
      throw new ConflictException('El documento no está eliminado');
    }

    document.status = 'active';
    const restoredDocument = await this.documentRepository.save(document);

    // Registrar en auditoría
    await this.auditService.logDocumentRestore(
      userId,
      id,
      request,
    );

    return restoredDocument;
  }

  async download(id: string, userId: string, request?: Request) {
    const document = await this.findOne(id);

    if (document.status === 'deleted') {
      throw new ConflictException('El documento está eliminado');
    }

    // Registrar descarga en auditoría
    await this.auditService.logDocumentDownload(
      userId,
      id,
      request,
    );

    try {
      const fileContent = await fs.readFile(document.file_path);
      return {
        file: fileContent,
        fileName: document.file_name,
        mimeType: document.mime_type,
      };
    } catch (error) {
      throw new BadRequestException('Error al leer el archivo');
    }
  }

  async getStats() {
    const total = await this.documentRepository.count();
    const active = await this.documentRepository.count({
      where: { status: 'active' },
    });
    const deleted = await this.documentRepository.count({
      where: { status: 'deleted' },
    });

    const categoryStats = await this.documentRepository
      .createQueryBuilder('document')
      .select('category.name', 'category')
      .addSelect('COUNT(document.id)', 'count')
      .leftJoin('document.category', 'category')
      .where('document.status = :status', { status: 'active' })
      .groupBy('category.name')
      .getRawMany();

    const totalSize = await this.documentRepository
      .createQueryBuilder('document')
      .select('SUM(document.file_size)', 'total')
      .where('document.status = :status', { status: 'active' })
      .getRawOne();

    return {
      total,
      active,
      deleted,
      categoryStats,
      totalSize: totalSize?.total || 0,
      totalSizeFormatted: this.formatFileSize(totalSize?.total || 0),
    };
  }

  async getRecentlyUploaded(limit: number = 10) {
    return await this.documentRepository.find({
      where: { status: 'active' },
      relations: {
        category: true,
        department: true,
        uploadedBy: true,
      },
      order: { created_at: 'DESC' },
      take: limit,
    });
  }

  private formatFileSize(bytes: number): string {
    if (bytes === 0) return '0 Bytes';
    const k = 1024;
    const sizes = ['Bytes', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(2)) + ' ' + sizes[i];
  }
}