import type { ApiRequest } from '../../../common/request';
import type { PiiHasher } from '../../../infrastructure/platform/pii-hasher.service';
import type { RequestMeta } from '../services/waitlist.service';

/** Client IP (Express `request.ip`) plus keyed hashes for consent evidence (no raw PII stored). */
export function requestMeta(request: ApiRequest, hasher: PiiHasher): RequestMeta {
  const ip = request.ip ?? null;
  return {
    ip,
    ipHash: hasher.hashOptional(ip),
    userAgentHash: hasher.hashOptional(request.header('user-agent')),
    locale: request.header('accept-language')?.split(',')[0]?.trim().slice(0, 16) ?? null,
  };
}
