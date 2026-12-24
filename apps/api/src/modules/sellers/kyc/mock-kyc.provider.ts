import { createHash } from 'node:crypto';

import type { KycCheckKind, KycProviderPort } from '@hunchlabs/application';

type KycResult = Awaited<ReturnType<KycProviderPort['verify']>>;

/** Name-match thresholds (Plan 02 §8.1): ≥ 85 auto-pass, 60–84 manual review, < 60 reject. */
export const NAME_MATCH_PASS = 85;
export const NAME_MATCH_REVIEW = 60;

/**
 * Deterministic outcomes keyed on test inputs (documented for the seller UI and tests):
 * - Names containing `MISMATCH` score 40 (reject band); `PARTIAL` scores 72 (manual review band).
 * - PAN digits `0000` (e.g. `ABCPE0000F`) → FAILED (no record); `9999` → ERROR (provider down).
 * - GSTIN whose 13th character is `9` → FAILED (registration cancelled).
 * - CIN containing `999999` or LLPIN ending `-9999` → FAILED (struck off).
 * - Udyam ending `0000000` → FAILED.
 * - FSSAI starting `0` → FAILED (not found); `99999999999999` → ERROR.
 * - Bank account ending `0000` → FAILED (invalid account); ending `9999` → ERROR.
 * Everything else passes with score 100.
 */
export function mockNameMatchScore(name: string | undefined): number {
  const upper = (name ?? '').toUpperCase();
  if (upper.includes('MISMATCH')) return 40;
  if (upper.includes('PARTIAL')) return 72;
  return 100;
}

const statusForScore = (score: number): KycResult['status'] => (score >= NAME_MATCH_PASS ? 'PASSED' : 'MISMATCH');

export class MockKycProvider implements KycProviderPort {
  readonly provider = 'mock';

  async verify(input: { kind: KycCheckKind; payload: Record<string, string> }): Promise<KycResult> {
    const { kind, payload } = input;
    const providerRef = `mock_${kind.toLowerCase()}_${createHash('sha256').update(`${kind}:${JSON.stringify(payload)}`).digest('hex').slice(0, 16)}`;
    const result = (status: KycResult['status'], nameMatchScore: number | null, summary: Record<string, unknown>): KycResult => ({
      status,
      providerRef,
      nameMatchScore,
      summary,
    });

    switch (kind) {
      case 'PAN': {
        const digits = (payload.pan ?? '').slice(5, 9);
        if (digits === '9999') return result('ERROR', null, { error: 'PROVIDER_UNAVAILABLE' });
        if (digits === '0000') return result('FAILED', null, { panStatus: 'NOT_FOUND' });
        const score = mockNameMatchScore(payload.name);
        return result(statusForScore(score), score, {
          panStatus: 'VALID',
          holderType: (payload.pan ?? '').charAt(3) || null,
          aadhaarLinked: true,
          nameMatchScore: score,
        });
      }
      case 'GSTIN': {
        const gstin = payload.gstin ?? '';
        if (gstin.charAt(12) === '9') {
          return result('FAILED', null, { gstStatus: 'Cancelled', stateCode: gstin.slice(0, 2) });
        }
        const score = mockNameMatchScore(payload.legalName);
        return result(statusForScore(score), score, {
          gstStatus: 'Active',
          registrationType: payload.gstMode === 'COMPOSITION' ? 'Composition' : 'Regular',
          gstStateCode: gstin.slice(0, 2),
          legalNameMatch: score,
        });
      }
      case 'CIN_LLPIN': {
        const value = payload.cinOrLlpin ?? '';
        if (value.includes('999999') || value.endsWith('-9999')) return result('FAILED', null, { companyStatus: 'Struck Off' });
        return result('PASSED', null, { companyStatus: 'Active' });
      }
      case 'UDYAM': {
        if ((payload.udyamNumber ?? '').endsWith('0000000')) return result('FAILED', null, { udyamStatus: 'NOT_FOUND' });
        return result('PASSED', null, { udyamStatus: 'Active', enterpriseType: 'Micro' });
      }
      case 'FSSAI': {
        const number = payload.fssaiNumber ?? '';
        if (number === '99999999999999') return result('ERROR', null, { error: 'PROVIDER_UNAVAILABLE' });
        if (number.startsWith('0')) return result('FAILED', null, { licenceStatus: 'NOT_FOUND' });
        return result('PASSED', null, { licenceStatus: 'Active', kindOfBusiness: 'Manufacturer', validUntil: '2028-12-31' });
      }
      case 'BANK_ACCOUNT': {
        const account = payload.accountNumber ?? '';
        if (account.endsWith('9999')) return result('ERROR', null, { error: 'PROVIDER_UNAVAILABLE' });
        if (account.endsWith('0000')) return result('FAILED', null, { accountStatus: 'INVALID' });
        const score = mockNameMatchScore(payload.name);
        return result(statusForScore(score), score, {
          accountStatus: 'VALID',
          ifsc: payload.ifsc ?? null,
          beneficiaryNameMatch: score,
        });
      }
      case 'NAME_MATCH': {
        const score = mockNameMatchScore(payload.name);
        return result(statusForScore(score), score, { nameMatchScore: score });
      }
      case 'DIGILOCKER':
        return result('ERROR', null, { error: 'UNSUPPORTED_CHECK' });
    }
  }
}
