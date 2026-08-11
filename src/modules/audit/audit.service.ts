import { Injectable } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository, Between } from 'typeorm';
import { Request } from 'express';
import { Audit } from './audit.entity';
import { CreateAuditDto } from './dto/create-audit.dto';
import { SearchAuditDto } from './dto/search-audit.dto';

@Injectable()
export class AuditService {
  constructor(
    @InjectRepository(Audit)
    private auditRepository: Repository<Audit>,
  ) {}

  async log(
    userId: string | null,
    action: string,
    entity: string,
    entityId: string | null = null,
    oldValues: Record<string, any> | null = null,
    newValues: Record<string, any> | null = null,
    request?: Request,
    metadata?: Record<string, any>,
  ): Promise<Audit> {
    const auditData: CreateAuditDto = {
      user_id: userId || undefined,
      action,
      entity,
      entity_id: entityId || undefined,
      old_values: oldValues || undefined,
      new_values: newValues || undefined,
      ip_address: request?.ip || request?.socket?.remoteAddress,
      user_agent: request?.headers?.['user-agent'],
      metadata,
    };

    const audit = this.auditRepository.create(auditData);
    return await this.auditRepository.save(audit);
  }

  async findAll(searchDto: SearchAuditDto) {
    const {
      search,
      user_id,
      action,
      entity,
      entity_id,
      from_date,
      to_date,
      page = 1,
      limit = 10,
      sort_by = 'created_at',
      sort_order = 'DESC',
    } = searchDto;

    const queryBuilder = this.auditRepository
      .createQueryBuilder('audit')
      .leftJoinAndSelect('audit.user', 'user');

    if (search) {
      queryBuilder.andWhere(
        '(audit.action ILIKE :search OR audit.entity ILIKE :search)',
        { search: `%${search}%` },
      );
    }

    if (user_id) {
      queryBuilder.andWhere('audit.user_id = :user_id', { user_id });
    }

    if (action) {
      queryBuilder.andWhere('audit.action = :action', { action });
    }

    if (entity) {
      queryBuilder.andWhere('audit.entity = :entity', { entity });
    }

    if (entity_id) {
      queryBuilder.andWhere('audit.entity_id = :entity_id', { entity_id });
    }

    if (from_date && to_date) {
      queryBuilder.andWhere(
        'audit.created_at BETWEEN :from_date AND :to_date',
        { from_date, to_date },
      );
    } else if (from_date) {
      queryBuilder.andWhere('audit.created_at >= :from_date', { from_date });
    } else if (to_date) {
      queryBuilder.andWhere('audit.created_at <= :to_date', { to_date });
    }

    queryBuilder.orderBy(`audit.${sort_by}`, sort_order);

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

  async findOne(id: string): Promise<Audit> {
    const audit = await this.auditRepository.findOne({
      where: { id },
      relations: { user: true },
    });

    if (!audit) {
      throw new Error(`Auditoría con ID ${id} no encontrada`);
    }

    return audit;
  }

  async getStats() {
    const total = await this.auditRepository.count();

    // Estadísticas por acción
    const actionStats = await this.auditRepository
      .createQueryBuilder('audit')
      .select('audit.action', 'action')
      .addSelect('COUNT(audit.id)', 'count')
      .groupBy('audit.action')
      .getRawMany();

    // Estadísticas por entidad
    const entityStats = await this.auditRepository
      .createQueryBuilder('audit')
      .select('audit.entity', 'entity')
      .addSelect('COUNT(audit.id)', 'count')
      .groupBy('audit.entity')
      .getRawMany();

    // Actividad por día (últimos 7 días)
    const sevenDaysAgo = new Date();
    sevenDaysAgo.setDate(sevenDaysAgo.getDate() - 7);

    const dailyStats = await this.auditRepository
      .createQueryBuilder('audit')
      .select('DATE(audit.created_at)', 'date')
      .addSelect('COUNT(audit.id)', 'count')
      .where('audit.created_at >= :sevenDaysAgo', { sevenDaysAgo })
      .groupBy('DATE(audit.created_at)')
      .orderBy('date', 'ASC')
      .getRawMany();

    return {
      total,
      actionStats,
      entityStats,
      dailyStats,
    };
  }

  // Métodos de ayuda para diferentes acciones
  async logLogin(userId: string, request?: Request) {
    return this.log(userId, 'LOGIN', 'user', userId, null, null, request);
  }

  async logLogout(userId: string, request?: Request) {
    return this.log(userId, 'LOGOUT', 'user', userId, null, null, request);
  }

  async logDocumentUpload(userId: string, documentId: string, data: any, request?: Request) {
    return this.log(
      userId,
      'DOCUMENT_UPLOAD',
      'document',
      documentId,
      null,
      data,
      request,
    );
  }

  async logDocumentDownload(userId: string, documentId: string, request?: Request) {
    return this.log(
      userId,
      'DOCUMENT_DOWNLOAD',
      'document',
      documentId,
      null,
      null,
      request,
    );
  }

  async logDocumentUpdate(userId: string, documentId: string, oldValues: any, newValues: any, request?: Request) {
    return this.log(
      userId,
      'DOCUMENT_UPDATE',
      'document',
      documentId,
      oldValues,
      newValues,
      request,
    );
  }

  async logDocumentDelete(userId: string, documentId: string, data: any, request?: Request) {
    return this.log(
      userId,
      'DOCUMENT_DELETE',
      'document',
      documentId,
      data,
      null,
      request,
    );
  }

  async logDocumentRestore(userId: string, documentId: string, request?: Request) {
    return this.log(
      userId,
      'DOCUMENT_RESTORE',
      'document',
      documentId,
      null,
      null,
      request,
    );
  }
}