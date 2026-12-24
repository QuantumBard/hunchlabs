#!/usr/bin/env node
/**
 * Writes the code-only Supabase Auth e-mail templates (Plan 01 T11) as HTML files and prints the
 * matching `supabase/config.toml` entries. Run after `pnpm --filter @hunchlabs/email build`:
 *
 *   pnpm --filter @hunchlabs/email export:supabase-templates            # → <repo>/supabase/templates
 *   pnpm --filter @hunchlabs/email export:supabase-templates -- --out /tmp/templates
 *
 * Hosted projects take the same HTML through the dashboard or `supabase config push`.
 */
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

import { AUTH_CODE_TEMPLATE_KEYS, supabaseAuthTemplate } from '../dist/index.js';

const here = dirname(fileURLToPath(import.meta.url));
const args = process.argv.slice(2).filter((arg) => arg !== '--');
const outIndex = args.indexOf('--out');
const outDir = resolve(outIndex >= 0 && args[outIndex + 1] ? args[outIndex + 1] : join(here, '..', '..', '..', 'supabase', 'templates'));

mkdirSync(outDir, { recursive: true });
const toml = [];
for (const key of AUTH_CODE_TEMPLATE_KEYS) {
  const template = supabaseAuthTemplate(key);
  const file = `${template.slot}.html`;
  writeFileSync(join(outDir, file), `${template.html}\n`, 'utf8');
  toml.push(`[auth.email.template.${template.slot}]`, `subject = ${JSON.stringify(template.subject)}`, `content_path = "./supabase/templates/${file}"`, '');
}
console.log(`Wrote ${AUTH_CODE_TEMPLATE_KEYS.length} templates to ${outDir}\n`);
console.log('# supabase/config.toml (content_path resolves from the project root)');
console.log(toml.join('\n'));
