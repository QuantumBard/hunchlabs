import { z } from 'zod';
import { pageInfoSchema } from './pagination.js';

export function singleResourceResponseSchema<T extends z.ZodTypeAny>(dataSchema: T) {
  return z.object({
    data: dataSchema,
    requestId: z.string(),
  });
}

export function paginatedResponseSchema<T extends z.ZodTypeAny>(itemSchema: T) {
  return z.object({
    data: z.array(itemSchema),
    page: pageInfoSchema,
    requestId: z.string(),
  });
}
