'use client';

import { useCallback, useState } from 'react';
import { uploadFile, type CatalogApi } from '@hunchlabs/api-client';
import type { AssetDto, ClientUploadPurpose } from '@hunchlabs/contracts';
import { describeApiError } from '@/lib/api/errors';

export type UploadStatus = 'idle' | 'uploading' | 'done' | 'error';

export interface UploadedItem {
  key: string;
  name: string;
  sizeBytes: number;
  status: UploadStatus;
  asset: AssetDto | null;
  error: string | null;
}

/**
 * Runs the signed-upload pipeline for each file (Plan 02 §4.6) and tracks per-file status.
 * `catalog` must be the org-scoped client for seller uploads, or the plain client for buyers.
 */
export function useUpload(catalog: Pick<CatalogApi, 'createUploadIntent' | 'completeUpload'>, purpose: ClientUploadPurpose) {
  const [items, setItems] = useState<UploadedItem[]>([]);

  const upload = useCallback(
    async (files: readonly File[]): Promise<AssetDto[]> => {
      const queued = files.map((file, index) => ({
        key: `${Date.now()}-${index}-${file.name}`,
        file,
      }));
      setItems((current) => [
        ...current,
        ...queued.map(({ key, file }) => ({ key, name: file.name, sizeBytes: file.size, status: 'uploading' as const, asset: null, error: null })),
      ]);
      const assets: AssetDto[] = [];
      for (const { key, file } of queued) {
        try {
          const asset = await uploadFile(catalog, file, purpose);
          assets.push(asset);
          setItems((current) => current.map((item) => (item.key === key ? { ...item, status: 'done', asset } : item)));
        } catch (error) {
          const message = describeApiError(error);
          setItems((current) => current.map((item) => (item.key === key ? { ...item, status: 'error', error: message } : item)));
        }
      }
      return assets;
    },
    [catalog, purpose],
  );

  const remove = useCallback((key: string) => setItems((current) => current.filter((item) => item.key !== key)), []);
  const reset = useCallback(() => setItems([]), []);
  const uploading = items.some((item) => item.status === 'uploading');
  const assetIds = items.flatMap((item) => (item.asset ? [item.asset.id] : []));

  return { items, upload, remove, reset, uploading, assetIds };
}
