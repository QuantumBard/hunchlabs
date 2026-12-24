import { Controller, Get, HttpStatus, Inject, Param, Put, Query, Req, Res } from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { UPLOAD_LIMITS_BYTES } from '@hunchlabs/contracts';
import type { Response } from 'express';

import { ApiException, forbidden, notFound } from '../../../common/errors/api.exception';
import type { ApiRequest } from '../../../common/request';
import { Public } from '../../identity/decorators';
import { LocalObjectStorage } from './local-object.storage';
import { mimeTypeForKey, type ObjectStoragePort, PRIVATE_DOCUMENT_STORAGE, PUBLIC_MEDIA_STORAGE } from './storage.ports';

/**
 * Local-only stand-in for R2 / Supabase Storage: receives signed PUTs and serves signed (private)
 * or open (public bucket) GETs. 404 whenever the configured adapters are not the local ones,
 * which is always the case in hosted environments.
 */
@ApiExcludeController()
@Public()
@Controller('dev-storage')
export class DevStorageController {
  constructor(
    @Inject(PUBLIC_MEDIA_STORAGE) private readonly publicStorage: ObjectStoragePort,
    @Inject(PRIVATE_DOCUMENT_STORAGE) private readonly privateStorage: ObjectStoragePort,
  ) {}

  @Put(':bucket/:token')
  async upload(
    @Param('bucket') bucket: string,
    @Param('token') token: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Req() request: ApiRequest,
    @Res() response: Response,
  ): Promise<void> {
    const { storage, key } = this.resolve(bucket, token);
    if (!storage.verify('put', key, Number(exp), sig ?? '')) {
      throw forbidden('FORBIDDEN', 'The upload link is invalid or has expired.');
    }
    let sizeBytes: number;
    try {
      sizeBytes = await storage.write(key, request, UPLOAD_LIMITS_BYTES.video);
    } catch (error) {
      if (error instanceof Error && error.message === 'PAYLOAD_TOO_LARGE') {
        throw new ApiException(HttpStatus.PAYLOAD_TOO_LARGE, 'VALIDATION_ERROR', 'The file is too large.');
      }
      throw error;
    }
    response.status(200).json({ data: { stored: true, sizeBytes }, requestId: request.requestId ?? 'req_unknown' });
  }

  @Get(':bucket/:token')
  download(
    @Param('bucket') bucket: string,
    @Param('token') token: string,
    @Query('exp') exp: string | undefined,
    @Query('sig') sig: string | undefined,
    @Res() response: Response,
  ): void {
    const { storage, key } = this.resolve(bucket, token);
    if (storage.visibility === 'PRIVATE' && !storage.verify('get', key, Number(exp), sig ?? '')) {
      throw forbidden('FORBIDDEN', 'The link is invalid or has expired.');
    }
    const stream = storage.openRead(key);
    if (!stream) throw notFound();
    response.setHeader('content-type', mimeTypeForKey(key));
    response.setHeader('cache-control', storage.visibility === 'PRIVATE' ? 'private, no-store' : 'public, max-age=300');
    response.setHeader('x-content-type-options', 'nosniff');
    stream.pipe(response);
  }

  private resolve(bucket: string, token: string): { storage: LocalObjectStorage; key: string } {
    const storage = [this.publicStorage, this.privateStorage].find(
      (candidate): candidate is LocalObjectStorage => candidate instanceof LocalObjectStorage && candidate.bucket === bucket,
    );
    const key = LocalObjectStorage.keyFromToken(token);
    if (!storage || !key) throw notFound();
    return { storage, key };
  }
}
