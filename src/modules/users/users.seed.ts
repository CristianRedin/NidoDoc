import { Injectable, OnModuleInit, Logger } from '@nestjs/common';
import { UsersService } from './users.service';
import { CreateUserDto } from './dto/create-user.dto';

@Injectable()
export class UsersSeed implements OnModuleInit {
  private readonly logger = new Logger(UsersSeed.name);

  constructor(private usersService: UsersService) {}

  async onModuleInit() {
    await this.createAdminUser();
  }

  private async createAdminUser() {
    try {
      const adminUser: CreateUserDto = {
        email: 'admin@sigedi.com',
        password: 'admin123',
        full_name: 'Administrador del Sistema',
      };

      await this.usersService.create(adminUser);
      this.logger.log('✅ Usuario admin creado exitosamente');
    } catch (error) {
      // Si el error es de duplicado, ignorar
      if (error.code === '23505' || error.message?.includes('ya está registrado')) {
        this.logger.log('ℹ️ El usuario admin ya existe');
      } else {
        this.logger.error('❌ Error al crear usuario admin:', error.message);
      }
    }
  }
}