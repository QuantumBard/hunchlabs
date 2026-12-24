import { hkdfSync } from 'node:crypto';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { Module } from '@nestjs/common';
import { type ApiEnv, isHostedEnvironment } from '@hunchlabs/config';

import { API_ENV } from '../../../config/api-config.module';
import { serviceUnavailable } from '../../sellers/shared/http';
import { DevStorageController } from './dev-storage.controller';
import { LocalObjectStorage } from './local-object.storage';
import { MEDIA_SCANNER, StubMediaScanner } from './media-scanner';
import { MediaUrls } from './media-urls.service';
import { R2ObjectStorage } from './r2-object.storage';
import {
  LOCAL_STORAGE_ROOT,
  type ObjectStoragePort,
  PRIVATE_DOCUMENT_STORAGE,
  PUBLIC_MEDIA_STORAGE,
  type PublicMediaStoragePort,
  type StorageProviderName,
} from './storage.ports';
import { SupabaseObjectStorage } from './supabase-object.storage';

export const DEFAULT_PUBLIC_BUCKET = 'public-media';

/** Hosted environment without credentials: fail on use (503), not at boot. */
class UnconfiguredStorage implements PublicMediaStoragePort {
  constructor(
    readonly provider: StorageProviderName,
    readonly bucket: string,
  ) {}

  private fail(): never {
    throw serviceUnavailable('File storage is not configured in this environment.', { provider: this.provider });
  }

  async createSignedUploadUrl(): Promise<never> {
    this.fail();
  }

  async createSignedDownloadUrl(): Promise<never> {
    this.fail();
  }

  async stat(): Promise<never> {
    this.fail();
  }

  publicUrl(): string {
    this.fail();
  }
}

function localSigningKey(env: ApiEnv): Buffer {
  return Buffer.from(hkdfSync('sha256', env.ENCRYPTION_KEY, 'hunchlabs', 'hunchlabs/dev-storage/v1', 32));
}

/**
 * Adapter selection. Real providers are used only in hosted environments (staging/production):
 * a developer `.env` that happens to hold Supabase or R2 credentials never makes local dev or
 * tests call those services. There is no STORAGE_PROVIDER env key yet (requested from main).
 */
export function createPublicMediaStorage(env: ApiEnv, rootDir: string): PublicMediaStoragePort {
  const bucket = env.R2_PUBLIC_BUCKET ?? DEFAULT_PUBLIC_BUCKET;
  if (isHostedEnvironment(env)) {
    if (env.R2_ENDPOINT && env.R2_ACCESS_KEY_ID && env.R2_SECRET_ACCESS_KEY && env.R2_PUBLIC_BUCKET && env.R2_PUBLIC_BASE_URL) {
      return new R2ObjectStorage({
        endpoint: env.R2_ENDPOINT,
        accessKeyId: env.R2_ACCESS_KEY_ID,
        secretAccessKey: env.R2_SECRET_ACCESS_KEY,
        bucket: env.R2_PUBLIC_BUCKET,
        publicBaseUrl: env.R2_PUBLIC_BASE_URL,
      });
    }
    return new UnconfiguredStorage('cloudflare_r2', bucket);
  }
  return new LocalObjectStorage(bucket, 'PUBLIC', { rootDir, baseUrl: env.API_BASE_URL, signingKey: localSigningKey(env) });
}

export function createPrivateDocumentStorage(env: ApiEnv, rootDir: string): ObjectStoragePort {
  const bucket = env.SUPABASE_STORAGE_PRIVATE_BUCKET;
  if (isHostedEnvironment(env)) {
    if (env.SUPABASE_URL && env.SUPABASE_SECRET_KEY) {
      return new SupabaseObjectStorage({ url: env.SUPABASE_URL, secretKey: env.SUPABASE_SECRET_KEY, bucket });
    }
    return new UnconfiguredStorage('supabase_storage', bucket);
  }
  return new LocalObjectStorage(bucket, 'PRIVATE', { rootDir, baseUrl: env.API_BASE_URL, signingKey: localSigningKey(env) });
}

@Module({
  controllers: [DevStorageController],
  providers: [
    { provide: LOCAL_STORAGE_ROOT, useValue: join(tmpdir(), 'hunchlabs-dev-storage') },
    {
      provide: PUBLIC_MEDIA_STORAGE,
      inject: [API_ENV, LOCAL_STORAGE_ROOT],
      useFactory: (env: ApiEnv, rootDir: string) => createPublicMediaStorage(env, rootDir),
    },
    {
      provide: PRIVATE_DOCUMENT_STORAGE,
      inject: [API_ENV, LOCAL_STORAGE_ROOT],
      useFactory: (env: ApiEnv, rootDir: string) => createPrivateDocumentStorage(env, rootDir),
    },
    { provide: MEDIA_SCANNER, useClass: StubMediaScanner },
    MediaUrls,
  ],
  exports: [PUBLIC_MEDIA_STORAGE, PRIVATE_DOCUMENT_STORAGE, MEDIA_SCANNER, MediaUrls],
})
export class StorageModule {}
