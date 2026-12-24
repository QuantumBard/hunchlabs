import { describe, expect, it } from 'vitest';

import { buildComplianceFields } from '@/components/seller/model/compliance-form';
import { friendlyValidationMessage } from '@/lib/validation-messages';

describe('validation copy', () => {
  it('rewrites zod defaults into product copy', () => {
    expect(friendlyValidationMessage('String must contain at most 120 character(s)')).toBe('Use 120 characters or fewer.');
    expect(friendlyValidationMessage('String must contain at least 1 character(s)')).toBe('This field is required.');
    expect(friendlyValidationMessage('Array must contain at least 1 element(s)')).toBe('Add at least one.');
    expect(friendlyValidationMessage('Number must be less than or equal to 100')).toBe('Must be 100 or less.');
    expect(friendlyValidationMessage('Expected string, received undefined')).toBe('This field is required.');
    expect(friendlyValidationMessage('Invalid email')).toBe('Enter a valid email address.');
    expect(friendlyValidationMessage("Invalid enum value. Expected 'A' | 'B', received 'C'")).toBe('Choose one of the options.');
  });

  it('keeps custom schema messages as written', () => {
    expect(friendlyValidationMessage('Invalid invite code')).toBe('Invalid invite code');
    expect(friendlyValidationMessage('Cohort: 3–64 lowercase letters, digits or hyphens')).toBe('Cohort: 3–64 lowercase letters, digits or hyphens');
  });
});

describe('compliance form fields', () => {
  it('keeps email inputs single-line even when the schema allows 320 characters', () => {
    const schema = {
      type: 'object',
      properties: {
        consumerCareEmail: { type: 'string', format: 'email', maxLength: 320 },
        ingredients: { type: 'string', maxLength: 2000 },
      },
      required: ['consumerCareEmail'],
    };
    const fields = buildComplianceFields(schema as never);
    const byKey = Object.fromEntries(fields.map((field) => [field.key, field]));
    expect(byKey['consumerCareEmail']).toMatchObject({ kind: 'text', inputType: 'email', multiline: false });
    expect(byKey['ingredients']).toMatchObject({ kind: 'text', multiline: true });
  });
});
