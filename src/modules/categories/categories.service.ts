import { Injectable, NotFoundException, ConflictException } from '@nestjs/common';
import { InjectRepository } from '@nestjs/typeorm';
import { Repository } from 'typeorm';
import { Category } from './category.entity';
import { CreateCategoryDto } from './dto/create-category.dto';
import { UpdateCategoryDto } from './dto/update-category.dto';

@Injectable()
export class CategoriesService {
  constructor(
    @InjectRepository(Category)
    private categoryRepository: Repository<Category>,
  ) {}

  // ✅ create - Crea una categoría
  async create(createCategoryDto: CreateCategoryDto): Promise<{ message: string; data: Category }> {
    const existingCategory = await this.categoryRepository.findOne({
      where: { name: createCategoryDto.name },
    });

    if (existingCategory) {
      throw new ConflictException(`La categoría "${createCategoryDto.name}" ya existe`);
    }

    const category = this.categoryRepository.create(createCategoryDto);
    const savedCategory = await this.categoryRepository.save(category);

    return {
      message: `✅ Categoría "${savedCategory.name}" creada exitosamente`,
      data: savedCategory,
    };
  }

  // ✅ findAll - Lista todas las categorías
  async findAll(): Promise<Category[]> {
    return await this.categoryRepository.find({
      relations: {
        parent: true,
        children: true,
      },
      order: { name: 'ASC' },
    });
  }

  // ✅ findTree - Árbol de categorías
  async findTree(): Promise<Category[]> {
    const categories = await this.categoryRepository.find({
      relations: {
        parent: true,
        children: true,
      },
      order: { name: 'ASC' },
    });

    const categoryMap = new Map();
    const roots: Category[] = [];

    categories.forEach(category => {
      categoryMap.set(category.id, { ...category, children: [] });
    });

    categories.forEach(category => {
      const mappedCategory = categoryMap.get(category.id);
      if (category.parent) {
        const parent = categoryMap.get(category.parent.id);
        if (parent) {
          parent.children.push(mappedCategory);
        }
      } else {
        roots.push(mappedCategory);
      }
    });

    return roots;
  }

  // ✅ findOne - Busca una categoría por ID
  async findOne(id: string): Promise<Category> {
    const category = await this.categoryRepository.findOne({
      where: { id },
      relations: {
        parent: true,
        children: true,
      },
    });

    if (!category) {
      throw new NotFoundException(`Categoría con ID ${id} no encontrada`);
    }

    return category;
  }

  // ✅ update - Actualiza una categoría
  async update(
    id: string,
    updateCategoryDto: UpdateCategoryDto,
  ): Promise<{ message: string; data: Category }> {
    const category = await this.findOne(id);

    if (updateCategoryDto.name && updateCategoryDto.name !== category.name) {
      const existingCategory = await this.categoryRepository.findOne({
        where: { name: updateCategoryDto.name },
      });
      if (existingCategory) {
        throw new ConflictException(`La categoría "${updateCategoryDto.name}" ya existe`);
      }
    }

    Object.assign(category, updateCategoryDto);
    const updatedCategory = await this.categoryRepository.save(category);

    return {
      message: `✅ Categoría "${updatedCategory.name}" actualizada exitosamente`,
      data: updatedCategory,
    };
  }

  // ✅ remove - Elimina una categoría
  async remove(id: string): Promise<{ message: string; id: string; name: string }> {
    const category = await this.findOne(id);

    const documentCount = await this.categoryRepository
      .createQueryBuilder('category')
      .leftJoin('category.documents', 'document')
      .where('category.id = :id', { id })
      .andWhere('document.status = :status', { status: 'active' })
      .getCount();

    if (documentCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la categoría "${category.name}" porque tiene ${documentCount} documentos asociados`,
      );
    }

    const childCount = await this.categoryRepository
      .createQueryBuilder('category')
      .where('category.parent_id = :id', { id })
      .getCount();

    if (childCount > 0) {
      throw new ConflictException(
        `No se puede eliminar la categoría "${category.name}" porque tiene ${childCount} subcategorías asociadas`,
      );
    }

    await this.categoryRepository.remove(category);

    return {
      message: `✅ Categoría "${category.name}" eliminada exitosamente`,
      id: category.id,
      name: category.name,
    };
  }
}