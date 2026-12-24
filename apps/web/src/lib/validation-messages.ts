/**
 * Zod's default English messages ("String must contain at most 120 character(s)") are developer
 * copy. Forms that show contract issues pass them through here; custom schema messages (e.g.
 * "Invalid invite code") are returned unchanged.
 */
const RULES: ReadonlyArray<readonly [RegExp, (match: RegExpMatchArray) => string]> = [
  [/^String must contain at most (\d+) character\(s\)$/, (m) => `Use ${m[1]} characters or fewer.`],
  [/^String must contain at least (\d+) character\(s\)$/, (m) => (m[1] === '1' ? 'This field is required.' : `Use at least ${m[1]} characters.`)],
  [/^String must contain exactly (\d+) character\(s\)$/, (m) => `Use exactly ${m[1]} characters.`],
  [/^Array must contain at most (\d+) element\(s\)$/, (m) => `Add at most ${m[1]}.`],
  [/^Array must contain at least (\d+) element\(s\)$/, (m) => (m[1] === '1' ? 'Add at least one.' : `Add at least ${m[1]}.`)],
  [/^Number must be less than or equal to (-?[\d.]+)$/, (m) => `Must be ${m[1]} or less.`],
  [/^Number must be greater than or equal to (-?[\d.]+)$/, (m) => `Must be ${m[1]} or more.`],
  [/^Number must be less than (-?[\d.]+)$/, (m) => `Must be less than ${m[1]}.`],
  [/^Number must be greater than (-?[\d.]+)$/, (m) => `Must be more than ${m[1]}.`],
  [/^Expected integer, received float$/, () => 'Enter a whole number.'],
  [/^Expected number, received nan$/, () => 'Enter a number.'],
  [/^Expected [\w ]+, received (undefined|null)$/, () => 'This field is required.'],
  [/^Expected [\w ]+, received \w+$/, () => 'Check this value.'],
  [/^Required$/, () => 'This field is required.'],
  [/^Invalid email$/, () => 'Enter a valid email address.'],
  [/^Invalid url$/, () => 'Enter a full link, starting with https://.'],
  [/^Invalid (date|datetime)$/, () => 'Enter a valid date.'],
  [/^Invalid enum value\b/, () => 'Choose one of the options.'],
  [/^Invalid( input)?$/, () => 'Check this value.'],
];

export function friendlyValidationMessage(message: string): string {
  for (const [pattern, render] of RULES) {
    const match = message.match(pattern);
    if (match) return render(match);
  }
  return message;
}
