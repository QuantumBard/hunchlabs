import type {
  AssetDto,
  CategoryDto,
  ComplianceSchemaId,
  NetQuantityUnit,
  ProductClaim,
  ProductDto,
  ProductMediaDto,
  ProductVariantDto,
} from '@hunchlabs/contracts';
import { COMPLIANCE_SCHEMA_IDS } from '@hunchlabs/contracts';
import type { Asset, Category, Product, ProductMedia, ProductVariant } from '@hunchlabs/database';

import { iso, minorToNumber } from '../sellers/shared/values';

export const LABEL_MEDIA_ROLES: ReadonlySet<string> = new Set(['LABEL_FRONT', 'LABEL_BACK', 'NUTRITION_PANEL', 'SIZE_CHART']);

export const asComplianceSchemaId = (value: string | null | undefined): ComplianceSchemaId | null =>
  value && (COMPLIANCE_SCHEMA_IDS as readonly string[]).includes(value) ? (value as ComplianceSchemaId) : null;

export function toCategoryDto(category: Category): CategoryDto {
  return {
    id: category.id,
    slug: category.slug,
    name: category.name,
    parentId: category.parentId,
    status: category.status,
    fulfilmentClass: category.fulfilmentClass,
    preorderEnabled: category.preorderEnabled,
    complianceSchemaId: asComplianceSchemaId(category.complianceSchemaId),
    requiredLicenceTypes: category.requiredLicenceTypes,
  };
}

export function toProductDto(product: Product): ProductDto {
  return {
    id: product.id,
    organisationId: product.organisationId,
    categoryId: product.categoryId,
    slug: product.slug,
    title: product.title,
    brandName: product.brandName,
    shortDescription: product.shortDescription,
    description: product.description,
    story: product.story,
    hsnCode: product.hsnCode,
    gstRateBps: product.gstRateBps,
    countryOfOrigin: product.countryOfOrigin,
    manufacturerName: product.manufacturerName,
    manufacturerAddress: product.manufacturerAddress,
    packerName: product.packerName,
    packerAddress: product.packerAddress,
    complianceSchemaId: asComplianceSchemaId(product.complianceSchemaId),
    complianceSchemaVersion: product.complianceSchemaVersion,
    complianceAttributes: (product.complianceAttributes ?? {}) as Record<string, unknown>,
    claims: (Array.isArray(product.claims) ? product.claims : []) as ProductClaim[],
    status: product.status,
    approvedRevision: product.approvedRevision,
    currentRevision: product.currentRevision,
    createdAt: iso(product.createdAt),
    updatedAt: iso(product.updatedAt),
  };
}

/** Base quantity of the LM 6(11) unit sale price per declared unit. */
const UNIT_BASE: Readonly<Record<string, { base: number; label: string }>> = {
  g: { base: 100, label: 'per 100 g' },
  kg: { base: 1, label: 'per kg' },
  ml: { base: 100, label: 'per 100 ml' },
  l: { base: 1, label: 'per l' },
  cm: { base: 1, label: 'per cm' },
  m: { base: 1, label: 'per m' },
  N: { base: 1, label: 'per unit' },
  pair: { base: 1, label: 'per pair' },
  set: { base: 1, label: 'per set' },
};

/** `₹1,234.50` with Indian digit grouping, from integer paise (no floats). */
export function formatInr(paise: bigint): string {
  const negative = paise < 0n;
  const abs = negative ? -paise : paise;
  const rupees = abs / 100n;
  const fraction = (abs % 100n).toString().padStart(2, '0');
  const digits = rupees.toString();
  const lastThree = digits.slice(-3);
  const rest = digits.slice(0, -3);
  const grouped = rest ? `${rest.replace(/\B(?=(\d{2})+(?!\d))/g, ',')},${lastThree}` : lastThree;
  return `${negative ? '-' : ''}₹${grouped}.${fraction}`;
}

/**
 * Unit sale price label (Legal Metrology (Packaged Commodities) Rules r. 6(11)):
 * price per 100 g / 100 ml / kg / l, or per unit for counted goods. HALF_UP to the paisa.
 */
export function unitSalePriceLabel(priceMinor: bigint, netQuantityValue: number, unit: string, unitsPerItem = 1): string | null {
  const entry = UNIT_BASE[unit as NetQuantityUnit];
  const quantity = BigInt(netQuantityValue) * BigInt(unitsPerItem);
  if (!entry || quantity <= 0n || priceMinor < 0n) return null;
  const numerator = priceMinor * BigInt(entry.base);
  const paise = (numerator * 2n + quantity) / (2n * quantity);
  return `${formatInr(paise)} ${entry.label}`;
}

export function toVariantDto(variant: ProductVariant): ProductVariantDto {
  return {
    id: variant.id,
    productId: variant.productId,
    sku: variant.sku,
    name: variant.name,
    attributes: (variant.attributes ?? {}) as Record<string, string>,
    netQuantityValue: variant.netQuantityValue,
    netQuantityUnit: variant.netQuantityUnit as NetQuantityUnit,
    mrpMinor: minorToNumber(variant.mrpMinor),
    unitSalePriceLabel: unitSalePriceLabel(variant.mrpMinor, variant.netQuantityValue, variant.netQuantityUnit),
    shippingWeightGrams: variant.shippingWeightGrams,
    lengthMm: variant.lengthMm,
    widthMm: variant.widthMm,
    heightMm: variant.heightMm,
    status: variant.status,
  };
}

export function toMediaDto(media: ProductMedia, url: string | null): ProductMediaDto {
  return {
    id: media.id,
    productId: media.productId,
    variantId: media.variantId,
    assetId: media.assetId,
    role: media.role,
    altText: media.altText,
    displayOrder: media.displayOrder,
    isRender: media.isRender,
    moderationStatus: media.moderationStatus,
    url,
    derivatives: null,
  };
}

export function toAssetDto(asset: Asset, publicUrl: string | null): AssetDto {
  return {
    id: asset.id,
    purpose: asset.purpose,
    mimeType: asset.mimeType,
    sizeBytes: Number(asset.sizeBytes),
    visibility: asset.visibility,
    scanStatus: asset.scanStatus,
    publicUrl,
    createdAt: iso(asset.createdAt),
  };
}
