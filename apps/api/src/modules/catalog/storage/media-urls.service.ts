import { Inject, Injectable } from '@nestjs/common';
import type { Asset } from '@hunchlabs/database';

import {
  PRIVATE_DOCUMENT_STORAGE,
  PRIVATE_URL_TTL_SEC,
  type PrivateDocumentStoragePort,
  PUBLIC_MEDIA_STORAGE,
  type PublicMediaStoragePort,
} from './storage.ports';

type AssetRef = Pick<Asset, 'storageKey' | 'visibility' | 'scanStatus' | 'uploadCompletedAt'>;

/** URL rules for stored files (Plan 02 §4.6). */
@Injectable()
export class MediaUrls {
  constructor(
    @Inject(PUBLIC_MEDIA_STORAGE) readonly publicStorage: PublicMediaStoragePort,
    @Inject(PRIVATE_DOCUMENT_STORAGE) readonly privateStorage: PrivateDocumentStoragePort,
  ) {}

  /** Buyer-facing URL: public, clean and approved media only. */
  publicUrl(asset: AssetRef, moderationStatus: string): string | null {
    if (asset.visibility !== 'PUBLIC' || asset.scanStatus !== 'CLEAN' || !asset.uploadCompletedAt || moderationStatus !== 'APPROVED') return null;
    return this.publicStorage.publicUrl(asset.storageKey);
  }

  /** Seller/admin preview: the public URL once approved, otherwise a short-lived signed URL. */
  async previewUrl(asset: AssetRef, moderationStatus: string): Promise<string | null> {
    if (!asset.uploadCompletedAt || asset.scanStatus === 'QUARANTINED') return null;
    const publicUrl = this.publicUrl(asset, moderationStatus);
    if (publicUrl) return publicUrl;
    const storage = asset.visibility === 'PUBLIC' ? this.publicStorage : this.privateStorage;
    return (await storage.createSignedDownloadUrl(asset.storageKey, PRIVATE_URL_TTL_SEC)).url;
  }

  /** Private file (KYB, POD, evidence): ≤ 5-minute signed URL. Callers audit the mint. */
  async signedUrl(asset: Pick<Asset, 'storageKey' | 'visibility'>): Promise<{ url: string; expiresAt: Date }> {
    const storage = asset.visibility === 'PUBLIC' ? this.publicStorage : this.privateStorage;
    return storage.createSignedDownloadUrl(asset.storageKey, PRIVATE_URL_TTL_SEC);
  }
}
