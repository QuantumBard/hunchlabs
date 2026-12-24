import { z } from 'zod';
import { manifestStatusSchema, shipmentAggregatorSchema, shipmentStatusSchema } from '../common/commerce-enums.js';
import { isoDateTimeSchema, uuidSchema } from '../common/primitives.js';
import { preorderNumberSchema } from '../preorders/index.js';

/** Whole-batch dispatch (Plan 02 §7.1–7.4, §11.4). */

export const manifestZoneSummarySchema = z.object({
  zoneCode: z.string(),
  orders: z.number().int().nonnegative(),
  itemsByTier: z.record(z.string(), z.number().int().nonnegative()),
  baseUnits: z.number().int().nonnegative(),
  weightGrams: z.number().int().nonnegative(),
});
export type ManifestZoneSummary = z.infer<typeof manifestZoneSummarySchema>;

/** `POST /batches/:batchId/manifest` (allowed from IN_PRODUCTION). */
export const buildManifestSchema = z.object({}).strict();
export type BuildManifestInput = z.infer<typeof buildManifestSchema>;

/** `POST /manifests/:manifestId/lock` 🔑: freezes the order set and address snapshots. */
export const lockManifestSchema = z.object({ confirm: z.literal(true) }).strict();
export type LockManifestInput = z.infer<typeof lockManifestSchema>;

export const dispatchManifestSchema = z.object({
  id: uuidSchema,
  batchId: uuidSchema,
  status: manifestStatusSchema,
  zoneSummary: z.array(manifestZoneSummarySchema),
  totalOrders: z.number().int().nonnegative(),
  shippedOrders: z.number().int().nonnegative(),
  deliveredOrders: z.number().int().nonnegative(),
  lockedAt: isoDateTimeSchema.nullable(),
  createdAt: isoDateTimeSchema,
});
export type DispatchManifestDto = z.infer<typeof dispatchManifestSchema>;

/** `GET /manifests/:manifestId/export?format=csv|pdf` ⬆: async export → short-lived URL; logged. */
export const manifestExportQuerySchema = z.object({ format: z.enum(['csv', 'pdf']) });
export type ManifestExportQuery = z.infer<typeof manifestExportQuerySchema>;

export const manifestExportSchema = z.object({
  exportId: uuidSchema,
  status: z.enum(['QUEUED', 'READY', 'FAILED']),
  downloadUrl: z.string().url().nullable(),
  expiresAt: isoDateTimeSchema.nullable(),
});
export type ManifestExportDto = z.infer<typeof manifestExportSchema>;

/** AWB: carrier waybill number. */
export const awbSchema = z.string().trim().regex(/^[A-Za-z0-9-]{6,40}$/, 'AWB of 6–40 letters, digits or dashes');

/** One row of the bulk-shipments CSV: `preorderNumber, carrier, awb, handedOverAt`. */
export const shipmentCsvRowSchema = z
  .object({
    preorderNumber: preorderNumberSchema,
    carrier: z.string().trim().min(2).max(60),
    awb: awbSchema,
    handedOverAt: isoDateTimeSchema,
    trackingUrl: z.string().url().max(500).optional(),
  })
  .strict();
export type ShipmentCsvRow = z.infer<typeof shipmentCsvRowSchema>;

export const SHIPMENT_CSV_HEADERS = ['preorderNumber', 'carrier', 'awb', 'handedOverAt', 'trackingUrl'] as const;
export const SHIPMENT_CSV_MAX_ROWS = 5_000;

/** `POST /manifests/:manifestId/shipments:bulk`: parsed rows (the CSV upload is parsed client- or server-side). */
export const bulkShipmentsSchema = z
  .object({
    rows: z
      .array(shipmentCsvRowSchema)
      .min(1)
      .max(SHIPMENT_CSV_MAX_ROWS)
      .refine((rows) => new Set(rows.map((r) => r.preorderNumber)).size === rows.length, 'Duplicate pre-order numbers'),
  })
  .strict();
export type BulkShipmentsInput = z.infer<typeof bulkShipmentsSchema>;

export const bulkShipmentsResultSchema = z.object({
  accepted: z.number().int().nonnegative(),
  rejected: z.array(z.object({ row: z.number().int().positive(), preorderNumber: z.string(), error: z.string() })),
});
export type BulkShipmentsResult = z.infer<typeof bulkShipmentsResultSchema>;

/** Statuses a seller may set manually (`PATCH /shipments/:shipmentId`); RTO/lost are carrier/admin-driven. */
export const sellerSettableShipmentStatusSchema = shipmentStatusSchema.extract([
  'LABEL_CREATED',
  'HANDED_OVER',
  'IN_TRANSIT',
  'OUT_FOR_DELIVERY',
  'DELIVERED',
  'DELIVERY_FAILED',
]);

export const updateShipmentSchema = z
  .object({
    status: sellerSettableShipmentStatusSchema.optional(),
    carrier: z.string().trim().min(2).max(60).optional(),
    awb: awbSchema.optional(),
    trackingUrl: z.string().url().max(500).nullable().optional(),
    handedOverAt: isoDateTimeSchema.optional(),
    deliveredAt: isoDateTimeSchema.optional(),
    /** Proof of delivery (private bucket). */
    podAssetId: uuidSchema.optional(),
  })
  .strict()
  .refine((v) => v.status !== 'DELIVERED' || v.deliveredAt !== undefined, {
    message: 'deliveredAt is required when marking DELIVERED',
    path: ['deliveredAt'],
  });
export type UpdateShipmentInput = z.infer<typeof updateShipmentSchema>;

export const shipmentSchema = z.object({
  id: uuidSchema,
  manifestId: uuidSchema,
  preorderId: uuidSchema,
  preorderNumber: z.string(),
  carrier: z.string(),
  awb: z.string().nullable(),
  trackingUrl: z.string().nullable(),
  aggregator: shipmentAggregatorSchema.nullable(),
  status: shipmentStatusSchema,
  handedOverAt: isoDateTimeSchema.nullable(),
  deliveredAt: isoDateTimeSchema.nullable(),
  podAssetId: uuidSchema.nullable(),
});
export type ShipmentDto = z.infer<typeof shipmentSchema>;

export const shipmentEventSchema = z.object({
  shipmentId: uuidSchema,
  status: shipmentStatusSchema,
  rawStatus: z.string(),
  occurredAt: isoDateTimeSchema,
  source: z.enum(['SELLER', 'WEBHOOK', 'ADMIN', 'SYSTEM']),
});
export type ShipmentEventDto = z.infer<typeof shipmentEventSchema>;
