import type { ApiRequest } from '../../../common/request';
import type { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';

/** Hashed request evidence for agreements and consents (no raw IP or user agent is stored). */
export function requestEvidence(request: ApiRequest, hasher: PiiHasher): { ipHash: string; userAgentHash: string } {
  const ip = request.ip ?? request.socket?.remoteAddress ?? 'unknown';
  const userAgent = request.header('user-agent') ?? 'unknown';
  return { ipHash: hasher.hash(`ip:${ip}`), userAgentHash: hasher.hash(`ua:${userAgent}`) };
}
