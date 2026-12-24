import type { ApiRequest } from './request';

/** Standard single-resource envelope `{ data, requestId }`. */
export function envelope<T>(request: ApiRequest, data: T): { data: T; requestId: string } {
  return { data, requestId: request.requestId ?? 'req_unknown' };
}
