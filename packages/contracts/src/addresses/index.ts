import { z } from 'zod';
import { indianStateCodeSchema, pincodeSchema } from '../common/india.js';
import { indianMobileE164Schema, isoDateTimeSchema, uuidSchema } from '../common/primitives.js';

/**
 * Buyer shipping address book (`/me/addresses`, Plan 02 §9.2 Address, §11.5).
 * PII: never in events or logs; masked to sellers until the batch is LOCKED.
 */
const addressFieldsSchema = z.object({
  name: z.string().trim().min(2).max(120),
  phoneE164: indianMobileE164Schema,
  line1: z.string().trim().min(3).max(200),
  line2: z.string().trim().max(200).optional(),
  landmark: z.string().trim().max(120).optional(),
  city: z.string().trim().min(2).max(80),
  district: z.string().trim().max(80).optional(),
  stateCode: indianStateCodeSchema,
  pincode: pincodeSchema,
  isDefault: z.boolean().default(false),
});

/** `POST /me/addresses`. The PIN must exist in `PincodeDirectory` and match `stateCode` (server-side). */
export const createAddressSchema = addressFieldsSchema.strict();
export type CreateAddressInput = z.infer<typeof createAddressSchema>;

/** `PATCH /me/addresses/:addressId`. */
export const updateAddressSchema = addressFieldsSchema.partial().strict();
export type UpdateAddressInput = z.infer<typeof updateAddressSchema>;

export const addressSchema = z.object({
  id: uuidSchema,
  name: z.string(),
  phoneE164: z.string(),
  line1: z.string(),
  line2: z.string().nullable(),
  landmark: z.string().nullable(),
  city: z.string(),
  district: z.string().nullable(),
  stateCode: indianStateCodeSchema,
  pincode: pincodeSchema,
  isDefault: z.boolean(),
  createdAt: isoDateTimeSchema,
  updatedAt: isoDateTimeSchema,
});
export type AddressDto = z.infer<typeof addressSchema>;

/** Address frozen on the pre-order at payment (`Preorder.shippingAddressSnapshot`). */
export const shippingAddressSnapshotSchema = addressSchema.omit({
  id: true,
  isDefault: true,
  createdAt: true,
  updatedAt: true,
});
export type ShippingAddressSnapshot = z.infer<typeof shippingAddressSnapshotSchema>;

/** Seller view before LOCKED: name initial, city, state, PIN prefix only. */
export const maskedShippingAddressSchema = z.object({
  nameInitial: z.string().max(2),
  city: z.string(),
  stateCode: indianStateCodeSchema,
  pincodePrefix: z.string().regex(/^\d{3}$/),
});
export type MaskedShippingAddress = z.infer<typeof maskedShippingAddressSchema>;

/** `PincodeDirectory` lookup result (India Post open data). */
export const pincodeLookupSchema = z.object({
  pincode: pincodeSchema,
  district: z.string(),
  stateCode: indianStateCodeSchema,
  deliveryStatus: z.enum(['DELIVERY', 'NON_DELIVERY']),
});
export type PincodeLookupDto = z.infer<typeof pincodeLookupSchema>;
