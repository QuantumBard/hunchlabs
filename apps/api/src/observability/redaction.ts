const REDACTED_KEYS = new Set([
  'authorization',
  'cookie',
  'token',
  'password',
  'secret',
  'email',
  'phone',
  'phoneE164',
  'answers',
]);

export function redactForLog(input: Record<string, unknown>): Record<string, unknown> {
  const output: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(input)) {
    if (REDACTED_KEYS.has(key)) {
      output[key] = '[REDACTED]';
    } else if (value && typeof value === 'object' && !Array.isArray(value)) {
      output[key] = redactForLog(value as Record<string, unknown>);
    } else {
      output[key] = value;
    }
  }
  return output;
}
