import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs';
import { join, relative, resolve } from 'node:path';

import { describe, expect, it } from 'vitest';

/**
 * Copy guard (Plan 03 §3.4, §10.1). Fails when retired or risky wording appears in public UI
 * source. Comments are ignored (they explain the rules); identifiers are not matched because
 * every rule uses word boundaries.
 */
const SRC = resolve(__dirname, '../../src');

/** Brief-level bans: every public surface, whoever owns it. */
const CORE_BANNED: ReadonlyArray<[label: string, pattern: RegExp]> = [
  ['Assured Batch Capital', /assured\s+batch\s+capital/i],
  ['escrow', /escrow/i],
  ['guaranteed', /guaranteed/i],
  ['18% GST', /18\s*%\s*GST/i],
  ['verified buyer network', /verified\s+buyer\s+network/i],
];

/** Stricter list for growth-owned marketing surfaces (Plan 03 §3.4 wording rules). */
const MARKETING_BANNED: ReadonlyArray<[label: string, pattern: RegExp]> = [
  ...CORE_BANNED,
  ['assured', /\bassured\b/i],
  ['batch capital', /batch\s+capital/i],
  ['capital', /\bcapital\b/i],
  ['guarantee', /\bguarantee/i],
  ['buyer network', /buyer\s+network/i],
  ['invest*', /\binvest/i],
  ['yield', /\byields?\b/i],
  ['profit share', /profit[\s-]+shar/i],
  ['deposit', /\bdeposits?\b/i],
  ['batch vault', /batch\s+vault/i],
  ['funded', /\bfunded\b/i],
  ['funding', /\bfunding\b/i],
  ['within 7 days', /within\s+7\s+days/i],
  ['pool', /\bpool(?:s|ed|ing)?\b/i],
  ['link to /studies', /href=["'{`]+\/studies/i],
];

const MARKETING_ROOTS = [
  'app/(marketing)',
  'app/waitlist',
  'app/og',
  'app/s',
  'app/layout.tsx',
  'app/sitemap.ts',
  'app/robots.ts',
  'components/marketing-shell.tsx',
];

/** Other public surfaces (buyer pages, checkout, public data copy). Missing paths are skipped. */
const PUBLIC_ROOTS = ['app/b', 'app/brands', 'app/discover', 'app/checkout', 'app/(buyer)', 'components/buyer', 'components/public', 'lib/public-data'];

function sourceFiles(root: string): string[] {
  const absolute = join(SRC, root);
  if (!existsSync(absolute)) return [];
  if (statSync(absolute).isFile()) return [absolute];
  return readdirSync(absolute, { recursive: true, encoding: 'utf8' })
    .map((entry) => join(absolute, entry))
    .filter((file) => /\.(tsx?|mdx?)$/.test(file) && !/\.test\.tsx?$/.test(file) && statSync(file).isFile());
}

/** Drops comment lines and inline comments; keeps strings and JSX text. */
function visibleLines(source: string): Array<{ line: number; text: string }> {
  const out: Array<{ line: number; text: string }> = [];
  let inBlock = false;
  source.split('\n').forEach((raw, index) => {
    let text = raw;
    if (inBlock) {
      const end = text.indexOf('*/');
      if (end === -1) return;
      text = text.slice(end + 2);
      inBlock = false;
    }
    text = text.replace(/\{?\/\*.*?\*\/\}?/g, '');
    const start = text.indexOf('/*');
    if (start !== -1) {
      inBlock = true;
      text = text.slice(0, start);
    }
    const trimmed = text.trim();
    if (trimmed.startsWith('//') || trimmed.startsWith('*')) return;
    text = text.replace(/(^|[\s;,(){}])\/\/(?!\/).*$/, '$1');
    if (text.trim()) out.push({ line: index + 1, text });
  });
  return out;
}

function violations(roots: string[], banned: ReadonlyArray<[string, RegExp]>): string[] {
  const found: string[] = [];
  for (const file of roots.flatMap(sourceFiles)) {
    for (const { line, text } of visibleLines(readFileSync(file, 'utf8'))) {
      for (const [label, pattern] of banned) {
        if (pattern.test(text)) found.push(`${relative(SRC, file)}:${line} contains "${label}": ${text.trim().slice(0, 120)}`);
      }
    }
  }
  return found;
}

describe('copy guard', () => {
  it('scans real files', () => {
    expect(MARKETING_ROOTS.flatMap(sourceFiles).length).toBeGreaterThan(15);
  });

  it('keeps retired and risky wording out of growth-owned marketing pages', () => {
    expect(violations(MARKETING_ROOTS, MARKETING_BANNED)).toEqual([]);
  });

  it('keeps the brief-level banned phrases out of every public surface', () => {
    expect(violations(PUBLIC_ROOTS, CORE_BANNED)).toEqual([]);
  });

  it('ignores comments but catches strings and JSX text', () => {
    const sample = [
      '// escrow is banned in copy',
      '/* guaranteed */ const ok = 1;',
      ' * Assured Batch Capital was retired',
      "const label = 'Fully guaranteed';",
      '<p>Held in escrow</p>',
      "const url = 'https://example.com/a'; // escrow",
      'const refunded = "Refunded automatically";',
    ].join('\n');
    const hits = visibleLines(sample).filter(({ text }) => MARKETING_BANNED.some(([, pattern]) => pattern.test(text)));
    expect(hits.map((hit) => hit.line)).toEqual([4, 5]);
  });
});
