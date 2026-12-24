import { mkdtempSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { afterAll, describe, expect, it } from 'vitest';
import { z } from 'zod';

import { formatInr, unitSalePriceLabel } from '../../../src/modules/catalog/catalog.mappers';
import { LocalObjectStorage } from '../../../src/modules/catalog/storage/local-object.storage';
import { StubMediaScanner } from '../../../src/modules/catalog/storage/media-scanner';
import { presignS3Url } from '../../../src/modules/catalog/storage/r2-object.storage';
import { zodToJsonSchema } from '../../../src/modules/catalog/zod-json-schema';

describe('INR formatting and unit sale price (Legal Metrology)', () => {
  it('groups digits the Indian way from integer paise', () => {
    expect(formatInr(0n)).toBe('₹0.00');
    expect(formatInr(99_950n)).toBe('₹999.50');
    expect(formatInr(12_345_678_90n)).toBe('₹1,23,45,678.90');
    expect(formatInr(-150_000n)).toBe('-₹1,500.00');
  });

  it('labels unit sale price per 100 g / per unit, half-up', () => {
    expect(unitSalePriceLabel(45_000n, 250, 'g')).toBe('₹180.00 per 100 g');
    expect(unitSalePriceLabel(10_000n, 3, 'N')).toBe('₹33.33 per unit');
    expect(unitSalePriceLabel(225_000n, 1, 'N', 2)).toBe('₹1,125.00 per unit');
    expect(unitSalePriceLabel(50_000n, 1, 'l')).toBe('₹500.00 per l');
    expect(unitSalePriceLabel(50_000n, 1, 'bushel')).toBeNull();
    expect(unitSalePriceLabel(50_000n, 0, 'g')).toBeNull();
  });
});

describe('compliance JSON Schema from zod', () => {
  it('renders the constructs the category forms use', () => {
    const schema = z
      .object({
        material: z.string().min(2).max(60).describe('Main material'),
        countryOfOrigin: z.enum(['IN', 'CN']),
        careEmail: z.string().email(),
        fibres: z.array(z.object({ name: z.string(), pct: z.number().int().min(1).max(100) })).min(1),
        notes: z.string().optional(),
      })
      .strict();
    const json = zodToJsonSchema(schema);
    expect(json).toMatchObject({
      type: 'object',
      additionalProperties: false,
      required: ['material', 'countryOfOrigin', 'careEmail', 'fibres'],
      properties: {
        material: { type: 'string', minLength: 2, maxLength: 60, description: 'Main material' },
        countryOfOrigin: { type: 'string', enum: ['IN', 'CN'] },
        careEmail: { type: 'string', format: 'email' },
        fibres: { type: 'array', minItems: 1 },
        notes: { type: 'string' },
      },
    });
  });
});

describe('object storage signing (no network)', () => {
  it('matches the AWS SigV4 presigned GET example', () => {
    const url = presignS3Url({
      method: 'GET',
      url: 'https://examplebucket.s3.amazonaws.com/test.txt',
      accessKeyId: 'AKIAIOSFODNN7EXAMPLE',
      secretAccessKey: 'wJalrXUtnFEMI/K7MDENG/bPxRfiCYEXAMPLEKEY',
      region: 'us-east-1',
      expiresInSec: 86_400,
      now: new Date('2013-05-24T00:00:00Z'),
    });
    expect(url).toBe(
      'https://examplebucket.s3.amazonaws.com/test.txt?X-Amz-Algorithm=AWS4-HMAC-SHA256&X-Amz-Credential=AKIAIOSFODNN7EXAMPLE%2F20130524%2Fus-east-1%2Fs3%2Faws4_request&X-Amz-Date=20130524T000000Z&X-Amz-Expires=86400&X-Amz-SignedHeaders=host&X-Amz-Signature=aeeed9bbccd4d02ee5c0109b86d86835f995330da4c265957d157751f604d404',
    );
  });

  const root = mkdtempSync(join(tmpdir(), 'hl-local-storage-'));
  afterAll(() => rmSync(root, { recursive: true, force: true }));
  const storage = new LocalObjectStorage('kyb-documents', 'PRIVATE', {
    rootDir: root,
    baseUrl: 'http://127.0.0.1:4999',
    signingKey: Buffer.from('unit-test-signing-key'),
  });

  it('signs local upload and download URLs that verify only for the same op, key and expiry', async () => {
    const key = 'org/abc/doc.pdf';
    const { uploadUrl, headers } = await storage.createSignedUploadUrl({ storageKey: key, mimeType: 'application/pdf', expiresInSec: 300 });
    expect(headers).toEqual({ 'content-type': 'application/pdf' });
    const url = new URL(uploadUrl);
    expect(url.pathname).toBe(`/v1/dev-storage/kyb-documents/${LocalObjectStorage.tokenFor(key)}`);
    const exp = Number(url.searchParams.get('exp'));
    const sig = url.searchParams.get('sig')!;
    expect(url.searchParams.get('op')).toBe('put');
    expect(storage.verify('put', key, exp, sig)).toBe(true);
    expect(storage.verify('get', key, exp, sig)).toBe(false);
    expect(storage.verify('put', 'org/abc/other.pdf', exp, sig)).toBe(false);
    expect(storage.verify('put', key, exp + 1, sig)).toBe(false);
    expect(storage.verify('put', key, Math.floor(Date.now() / 1000) - 10, sig)).toBe(false);
  });

  it('refuses path traversal in storage tokens', () => {
    expect(LocalObjectStorage.keyFromToken(LocalObjectStorage.tokenFor('org/abc/doc.pdf'))).toBe('org/abc/doc.pdf');
    expect(LocalObjectStorage.keyFromToken(Buffer.from('../../etc/passwd').toString('base64url'))).toBeNull();
  });

  it('quarantines the stub signature and passes everything else', async () => {
    const scanner = new StubMediaScanner();
    expect(await scanner.scan({ sha256: `deadbeef${'0'.repeat(56)}`, mimeType: 'image/png', sizeBytes: 10, storageKey: 'k' } as never)).toMatchObject({ status: 'QUARANTINED' });
    expect(await scanner.scan({ sha256: 'a'.repeat(64), mimeType: 'image/png', sizeBytes: 10, storageKey: 'k' } as never)).toEqual({ status: 'CLEAN' });
  });
});
