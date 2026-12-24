import { Injectable } from '@nestjs/common';
import { COMPLIANCE_SCHEMAS, type CategoryComplianceSchemaResponse, type CategoryDto, type MediaRole } from '@hunchlabs/contracts';

import { notFound } from '../../../common/errors/api.exception';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { asComplianceSchemaId, toCategoryDto } from '../catalog.mappers';
import { zodToJsonSchema } from '../zod-json-schema';

/** Categories (Plan 02 §4.1, §4.3): public read; the compliance schema drives the dynamic product form. */
@Injectable()
export class CategoriesService {
  private readonly jsonSchemaCache = new Map<string, Record<string, unknown>>();

  constructor(private readonly prisma: PrismaService) {}

  async list(): Promise<CategoryDto[]> {
    const categories = await this.prisma.category.findMany({
      where: { status: 'ACTIVE' },
      orderBy: [{ sortOrder: 'asc' }, { name: 'asc' }],
    });
    return categories.map(toCategoryDto);
  }

  async complianceSchema(slug: string): Promise<CategoryComplianceSchemaResponse> {
    const category = await this.prisma.category.findUnique({ where: { slug } });
    const schemaId = asComplianceSchemaId(category?.complianceSchemaId);
    if (!category || category.status !== 'ACTIVE' || !schemaId) throw notFound('This category has no compliance schema.');
    const entry = COMPLIANCE_SCHEMAS[schemaId];
    let jsonSchema = this.jsonSchemaCache.get(schemaId);
    if (!jsonSchema) {
      jsonSchema = { $schema: 'https://json-schema.org/draft/2020-12/schema', $id: `hunchlabs:compliance:${schemaId}`, ...zodToJsonSchema(entry.schema) };
      this.jsonSchemaCache.set(schemaId, jsonSchema);
    }
    return {
      categoryId: category.id,
      complianceSchemaId: schemaId,
      version: entry.version,
      jsonSchema,
      returnPolicyCodes: [...entry.returnPolicyCodes],
      requiredMediaRoles: [...entry.requiredMediaRoles] as MediaRole[],
    };
  }
}
