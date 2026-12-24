import type { AddressDto, CreateAddressInput, UpdateAddressInput } from '@hunchlabs/contracts';
import type { Prisma } from '@hunchlabs/database';

import type { MoneyContext } from '../context.js';
import { inTx } from '../db.js';
import { notFound, semantic } from '../errors.js';

type AddressRow = Prisma.AddressGetPayload<object>;

export function addressDto(a: AddressRow): AddressDto {
  return {
    id: a.id,
    name: a.name,
    phoneE164: a.phoneE164,
    line1: a.line1,
    line2: a.line2,
    landmark: a.landmark,
    city: a.city,
    district: a.district,
    stateCode: a.stateCode as AddressDto['stateCode'],
    pincode: a.pincode,
    isDefault: a.isDefault,
    createdAt: a.createdAt.toISOString(),
    updatedAt: a.updatedAt.toISOString(),
  };
}

/** Normalised (line1, line2, city, PIN) → keyed hash for address-cluster risk checks (§8.2). */
export function addressFingerprint(ctx: MoneyContext, a: { line1: string; line2?: string | null | undefined; city: string; pincode: string }): string {
  const normalised = [a.line1, a.line2 ?? '', a.city, a.pincode]
    .map((part) => part.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim())
    .join('|');
  return ctx.fingerprints.hash(normalised);
}

/** The PIN must exist in the directory and belong to the state (skipped while the directory is empty). */
async function assertPincode(ctx: MoneyContext, pincode: string, stateCode: string): Promise<void> {
  const entry = await ctx.db.pincodeDirectory.findUnique({ where: { pincode } });
  if (entry) {
    if (entry.stateCode !== stateCode) throw semantic('This PIN code belongs to another state.', { field: 'pincode', pincode, stateCode: entry.stateCode });
    return;
  }
  if ((await ctx.db.pincodeDirectory.count()) > 0) throw semantic('We could not find this PIN code.', { field: 'pincode', pincode });
}

export async function listAddresses(ctx: MoneyContext, userId: string): Promise<AddressDto[]> {
  const rows = await ctx.db.address.findMany({ where: { userId, deletedAt: null }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'desc' }] });
  return rows.map(addressDto);
}

export async function createAddress(ctx: MoneyContext, userId: string, input: CreateAddressInput): Promise<AddressDto> {
  await assertPincode(ctx, input.pincode, input.stateCode);
  return inTx(ctx.db, async (tx) => {
    const count = await tx.address.count({ where: { userId, deletedAt: null } });
    if (count >= 20) throw semantic('You can keep up to 20 addresses.');
    const isDefault = input.isDefault || count === 0;
    if (isDefault) await tx.address.updateMany({ where: { userId, isDefault: true, deletedAt: null }, data: { isDefault: false } });
    const row = await tx.address.create({
      data: {
        userId,
        name: input.name,
        phoneE164: input.phoneE164,
        line1: input.line1,
        line2: input.line2 ?? null,
        landmark: input.landmark ?? null,
        city: input.city,
        district: input.district ?? null,
        stateCode: input.stateCode,
        pincode: input.pincode,
        isDefault,
        normalisedHash: addressFingerprint(ctx, input),
      },
    });
    return addressDto(row);
  });
}

export async function updateAddress(ctx: MoneyContext, userId: string, addressId: string, input: UpdateAddressInput): Promise<AddressDto> {
  const current = await ctx.db.address.findFirst({ where: { id: addressId, userId, deletedAt: null } });
  if (!current) throw notFound('Address');
  const next = { ...current, ...Object.fromEntries(Object.entries(input).filter(([, v]) => v !== undefined)) } as AddressRow & { isDefault: boolean };
  if (input.pincode !== undefined || input.stateCode !== undefined) await assertPincode(ctx, next.pincode, next.stateCode);
  return inTx(ctx.db, async (tx) => {
    if (input.isDefault === true) await tx.address.updateMany({ where: { userId, isDefault: true, deletedAt: null, NOT: { id: addressId } }, data: { isDefault: false } });
    const row = await tx.address.update({
      where: { id: addressId },
      data: {
        name: next.name,
        phoneE164: next.phoneE164,
        line1: next.line1,
        line2: next.line2,
        landmark: next.landmark,
        city: next.city,
        district: next.district,
        stateCode: next.stateCode,
        pincode: next.pincode,
        ...(input.isDefault !== undefined ? { isDefault: input.isDefault } : {}),
        normalisedHash: addressFingerprint(ctx, next),
      },
    });
    return addressDto(row);
  });
}

/** Soft delete: pre-orders keep their frozen address snapshot. */
export async function deleteAddress(ctx: MoneyContext, userId: string, addressId: string): Promise<void> {
  await inTx(ctx.db, async (tx) => {
    const row = await tx.address.findFirst({ where: { id: addressId, userId, deletedAt: null } });
    if (!row) throw notFound('Address');
    await tx.address.update({ where: { id: addressId }, data: { deletedAt: ctx.now(), isDefault: false } });
    if (row.isDefault) {
      const next = await tx.address.findFirst({ where: { userId, deletedAt: null }, orderBy: { createdAt: 'desc' } });
      if (next) await tx.address.update({ where: { id: next.id }, data: { isDefault: true } });
    }
  });
}
