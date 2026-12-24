import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';

import { API_ENV } from '../../../config/api-config.module';

const VERSION = 1;
const IV_BYTES = 12;
const TAG_BYTES = 16;

/**
 * Field-level encryption for PAN and bank account numbers (Plan 02 §8.5): AES-256-GCM with a
 * key derived from ENCRYPTION_KEY (HKDF-SHA256, dedicated info string). Blob layout:
 * `version(1) | iv(12) | tag(16) | ciphertext`. Plaintext never leaves the API; DTOs carry the
 * last four characters only.
 */
@Injectable()
export class FieldCipher {
  private readonly key: Buffer;

  constructor(@Inject(API_ENV) env: Pick<ApiEnv, 'ENCRYPTION_KEY'>) {
    this.key = Buffer.from(hkdfSync('sha256', env.ENCRYPTION_KEY, 'hunchlabs', 'hunchlabs/field-encryption/v1', 32));
  }

  encrypt(plaintext: string, associatedData = ''): Uint8Array<ArrayBuffer> {
    const iv = randomBytes(IV_BYTES);
    const cipher = createCipheriv('aes-256-gcm', this.key, iv);
    if (associatedData) cipher.setAAD(Buffer.from(associatedData, 'utf8'));
    const ciphertext = Buffer.concat([cipher.update(plaintext, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return new Uint8Array(Buffer.concat([Buffer.from([VERSION]), iv, tag, ciphertext]));
  }

  decrypt(blob: Uint8Array, associatedData = ''): string {
    const buffer = Buffer.from(blob);
    if (buffer.length < 1 + IV_BYTES + TAG_BYTES || buffer[0] !== VERSION) {
      throw new Error('Unsupported ciphertext');
    }
    const iv = buffer.subarray(1, 1 + IV_BYTES);
    const tag = buffer.subarray(1 + IV_BYTES, 1 + IV_BYTES + TAG_BYTES);
    const ciphertext = buffer.subarray(1 + IV_BYTES + TAG_BYTES);
    const decipher = createDecipheriv('aes-256-gcm', this.key, iv);
    if (associatedData) decipher.setAAD(Buffer.from(associatedData, 'utf8'));
    decipher.setAuthTag(tag);
    return Buffer.concat([decipher.update(ciphertext), decipher.final()]).toString('utf8');
  }
}
