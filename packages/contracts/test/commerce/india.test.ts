import { describe, expect, it } from 'vitest';
import {
  GST_STATE_CODE_BY_STATE,
  INDIAN_STATE_CODES,
  cinOrLlpinSchema,
  fssaiSchema,
  gstinCheckCharacter,
  gstinPan,
  gstinSchema,
  gstinStateCode,
  ifscSchema,
  indianStateCodeSchema,
  isValidGstin,
  panHolderType,
  panSchema,
  pincodeSchema,
  udyamSchema,
} from '../../src/commerce.js';

describe('pincodeSchema', () => {
  it('accepts 6-digit PINs not starting with 0', () => {
    expect(pincodeSchema.safeParse('560001').success).toBe(true);
    expect(pincodeSchema.safeParse('110011').success).toBe(true);
  });
  it.each(['060001', '56001', '5600011', '56000A', ''])('rejects %s', (pin) => {
    expect(pincodeSchema.safeParse(pin).success).toBe(false);
  });
});

describe('panSchema', () => {
  it('accepts AAAAA9999A and exposes the holder type', () => {
    expect(panSchema.safeParse('AAPFU0939F').success).toBe(true);
    expect(panHolderType('AAPFU0939F')).toBe('F');
    expect(panHolderType('ABCPE1234F')).toBe('P');
  });
  it.each(['aapfu0939f', 'AAPF0939FF', 'AAPFU0939', 'AAPFU09391'])('rejects %s', (pan) => {
    expect(panSchema.safeParse(pan).success).toBe(false);
  });
  it('returns null holder type for malformed PAN', () => {
    expect(panHolderType('bad')).toBeNull();
  });
});

describe('gstinSchema', () => {
  // Known-good GSTIN (check character computed with the mod-36 algorithm).
  const GOOD = '27AAPFU0939F1ZV';

  it('computes the check character', () => {
    expect(gstinCheckCharacter('27AAPFU0939F1Z')).toBe('V');
    expect(gstinCheckCharacter('29ABCDE1234F1Z')).toBe('W');
    expect(gstinCheckCharacter('07AAACH7409R1Z')).toBe('3');
  });

  it('accepts a valid GSTIN', () => {
    expect(isValidGstin(GOOD)).toBe(true);
    expect(gstinSchema.safeParse(GOOD).success).toBe(true);
    expect(gstinSchema.safeParse('29ABCDE1234F1ZW').success).toBe(true);
    expect(gstinSchema.safeParse('07AAACH7409R1Z3').success).toBe(true);
  });

  it('rejects a GSTIN with a flipped check character', () => {
    expect(gstinSchema.safeParse('27AAPFU0939F1ZW').success).toBe(false);
  });

  it('rejects a GSTIN with a flipped body character', () => {
    // Change one PAN digit: the check character no longer matches.
    expect(gstinSchema.safeParse('27AAPFU0938F1ZV').success).toBe(false);
  });

  it('rejects malformed or unknown-state GSTINs', () => {
    expect(gstinSchema.safeParse('27AAPFU0939F1Z').success).toBe(false);
    expect(gstinSchema.safeParse('27aapfu0939f1zv').success).toBe(false);
    expect(gstinSchema.safeParse('27AAPFU0939F0ZV').success).toBe(false); // entity char 0 not allowed
    const unknownState = `99AAPFU0939F1Z${gstinCheckCharacter('99AAPFU0939F1Z')}`;
    expect(gstinSchema.safeParse(unknownState).success).toBe(false);
  });

  it('extracts state and PAN', () => {
    expect(gstinStateCode(GOOD)).toBe('MH');
    expect(gstinPan(GOOD)).toBe('AAPFU0939F');
  });
});

describe('other identifiers', () => {
  it('ifsc', () => {
    expect(ifscSchema.safeParse('HDFC0001234').success).toBe(true);
    expect(ifscSchema.safeParse('HDFC1001234').success).toBe(false);
    expect(ifscSchema.safeParse('hdfc0001234').success).toBe(false);
  });
  it('fssai', () => {
    expect(fssaiSchema.safeParse('10020042007183').success).toBe(true);
    expect(fssaiSchema.safeParse('1002004200718').success).toBe(false);
    expect(fssaiSchema.safeParse('1002004200718A').success).toBe(false);
  });
  it('udyam', () => {
    expect(udyamSchema.safeParse('UDYAM-KR-03-0012345').success).toBe(true);
    expect(udyamSchema.safeParse('UDYAM-KR-3-0012345').success).toBe(false);
  });
  it('cin / llpin', () => {
    expect(cinOrLlpinSchema.safeParse('U72900KA2015PTC082988').success).toBe(true);
    expect(cinOrLlpinSchema.safeParse('AAB-1234').success).toBe(true);
    expect(cinOrLlpinSchema.safeParse('X72900KA2015PTC082988').success).toBe(false);
  });
});

describe('state codes', () => {
  it('has 36 states/UTs, each with a GST state code', () => {
    expect(INDIAN_STATE_CODES).toHaveLength(36);
    for (const code of INDIAN_STATE_CODES) {
      expect(GST_STATE_CODE_BY_STATE[code]).toMatch(/^\d{2}$/);
    }
    expect(new Set(Object.values(GST_STATE_CODE_BY_STATE)).size).toBe(36);
  });
  it('uses ISO 3166-2:IN suffixes', () => {
    expect(indianStateCodeSchema.safeParse('KA').success).toBe(true);
    expect(indianStateCodeSchema.safeParse('TG').success).toBe(true);
    expect(indianStateCodeSchema.safeParse('KAR').success).toBe(false);
    expect(indianStateCodeSchema.safeParse('ka').success).toBe(false);
    expect(GST_STATE_CODE_BY_STATE.KA).toBe('29');
    expect(GST_STATE_CODE_BY_STATE.MH).toBe('27');
    expect(GST_STATE_CODE_BY_STATE.DL).toBe('07');
  });
});
