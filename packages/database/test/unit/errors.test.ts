import { describe, expect, it } from 'vitest';

import { DB_ERROR_CODES, postgresErrorCode } from '../../src/errors.js';

describe('postgresErrorCode', () => {
  it('reads HL codes from trigger messages, including deferred ones surfaced at COMMIT', () => {
    const error = new Error(
      'Error in connector: Error querying the database: ERROR: HL002: ledger journal 1 is unbalanced (entries 2, sum 5, mixed-currency entries 0)',
    );
    expect(postgresErrorCode(error)).toBe(DB_ERROR_CODES.LEDGER_UNBALANCED);
  });

  it('reads the SQLSTATE from a PostgresError debug string without matching words', () => {
    const error = new Error(
      'Raw query failed. Code: `23514`. Message: `ERROR: new row … PostgresError { code: "23514", message: "new row for relation \\"users\\" violates check constraint \\"users_phone_e164_format\\"" }',
    );
    expect(postgresErrorCode(error)).toBe('23514');
  });

  it('prefers meta.code and maps Prisma unique/foreign-key errors', () => {
    expect(postgresErrorCode({ code: 'P2010', meta: { code: '23505' }, message: '' })).toBe('23505');
    expect(postgresErrorCode({ code: 'P2002', message: 'Unique constraint failed on the fields: (`slug`)' })).toBe('23505');
    expect(postgresErrorCode({ code: 'P2003', message: 'Foreign key constraint violated' })).toBe('23503');
    expect(postgresErrorCode({ message: 'violates check constraint "x"' })).toBe('23514');
  });

  it('returns null for non-database errors', () => {
    expect(postgresErrorCode(new Error('boom'))).toBeNull();
    expect(postgresErrorCode(null)).toBeNull();
    expect(postgresErrorCode('HL001: string')).toBeNull();
  });
});
