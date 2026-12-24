import { z } from 'zod';
import type { FulfilmentClass } from '../../common/commerce-enums.js';
import { apparelComplianceSchema } from './apparel.js';
import type { ReturnPolicyCode } from './common.js';
import { foodPackagedComplianceSchema } from './food.js';
import { homeNonElectricalComplianceSchema } from './home.js';

export * from './apparel.js';
export * from './common.js';
export * from './food.js';
export * from './home.js';

/**
 * Versioned category compliance schemas (Plan 02 §4.3), keyed by
 * `Category.complianceSchemaId`. Versions are immutable: a change ships as
 * `@2` and products store `complianceSchemaVersion`.
 */
export const COMPLIANCE_SCHEMA_IDS = ['food_packaged@1', 'apparel@1', 'home_nonelectrical@1'] as const;
export const complianceSchemaIdSchema = z.enum(COMPLIANCE_SCHEMA_IDS);
export type ComplianceSchemaId = z.infer<typeof complianceSchemaIdSchema>;

export interface ComplianceSchemaEntry {
  id: ComplianceSchemaId;
  version: number;
  fulfilmentClass: FulfilmentClass;
  schema: z.ZodTypeAny;
  /** Allowed return policy codes; the first is the category default. */
  returnPolicyCodes: readonly ReturnPolicyCode[];
  /** Licence types a seller must hold before submitting products (Plan 02 §3.1 step 4). */
  requiredLicenceTypes: readonly string[];
  /** Media roles required before submit (label artwork for packaged goods, size chart for apparel; §4.2, §5.2). */
  requiredMediaRoles: readonly string[];
}

export const COMPLIANCE_SCHEMAS: Readonly<Record<ComplianceSchemaId, ComplianceSchemaEntry>> = {
  'food_packaged@1': {
    id: 'food_packaged@1',
    version: 1,
    fulfilmentClass: 'AMBIENT_FOOD',
    schema: foodPackagedComplianceSchema,
    returnPolicyCodes: ['FOOD_DAMAGE_ONLY_48H'],
    requiredLicenceTypes: ['FSSAI'],
    requiredMediaRoles: ['PRIMARY', 'LABEL_FRONT', 'LABEL_BACK', 'NUTRITION_PANEL'],
  },
  'apparel@1': {
    id: 'apparel@1',
    version: 1,
    fulfilmentClass: 'APPAREL',
    schema: apparelComplianceSchema,
    returnPolicyCodes: ['APPAREL_DEFECT_7D', 'APPAREL_RETURN_14D'],
    requiredLicenceTypes: [],
    requiredMediaRoles: ['PRIMARY', 'SIZE_CHART'],
  },
  'home_nonelectrical@1': {
    id: 'home_nonelectrical@1',
    version: 1,
    fulfilmentClass: 'HOME_NONELECTRICAL',
    schema: homeNonElectricalComplianceSchema,
    returnPolicyCodes: ['HOME_DAMAGE_48H', 'HOME_RETURN_7D'],
    requiredLicenceTypes: [],
    requiredMediaRoles: ['PRIMARY'],
  },
};

/** Validates `Product.complianceAttributes` against the category's schema. */
export function parseComplianceAttributes(
  complianceSchemaId: ComplianceSchemaId,
  attributes: unknown,
): z.SafeParseReturnType<unknown, unknown> {
  return COMPLIANCE_SCHEMAS[complianceSchemaId].schema.safeParse(attributes);
}
