#!/usr/bin/env node
// Lints Firebase App Hosting config (apps/{web,admin}/apphosting*.yaml) after conversion to JSON.
//
//   for f in apps/*/apphosting*.yaml; do yq -o=json '.' "$f" > "$DIR/$(echo "$f" | tr / _).json"; done
//   node infra/ci/check-apphosting.mjs "$DIR"/apps_*.json
//
// File names must look like apps_<app>_apphosting[.<env>].yaml.json (the loop above produces that).
// Checks (Plan 01 §10.6): known keys only; each env entry has exactly one of value/secret;
// availability is BUILD/RUNTIME; NEXT_PUBLIC_* never uses `secret` and secret-looking names never
// use `value`; no duplicates; each overlay defines the per-env variables and a matching APP_ENV;
// merged minInstances <= maxInstances.
import fs from 'node:fs';
import path from 'node:path';

const TOP_KEYS = new Set(['runConfig', 'env', 'scripts', 'outputFiles']);
const RUN_KEYS = new Set(['cpu', 'memoryMiB', 'concurrency', 'minInstances', 'maxInstances', 'vpcAccess']);
const ENV_KEYS = new Set(['variable', 'value', 'secret', 'availability']);
const AVAILABILITY = new Set(['BUILD', 'RUNTIME']);
const SECRET_LOOKING = /(SECRET|PASSWORD|PASSWD|PRIVATE|TOKEN|CREDENTIAL|API_KEY|AUTH_KEY|_DSN$|DATABASE_URL|REDIS_URL|DIRECT_URL)/;
const OVERLAY_REQUIRED = {
  web: [
    'NEXT_PUBLIC_APP_ENV',
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_API_BASE_URL',
    'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
    'API_INTERNAL_BASE_URL',
  ],
  admin: [
    'NEXT_PUBLIC_APP_ENV',
    'NEXT_PUBLIC_SUPABASE_URL',
    'NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY',
    'NEXT_PUBLIC_API_BASE_URL',
    'NEXT_PUBLIC_TURNSTILE_SITE_KEY',
    'API_INTERNAL_BASE_URL',
    'STAFF_EMAIL_DOMAINS',
  ],
};

const errors = [];
const fail = (file, msg) => errors.push(`${file}: ${msg}`);

const files = process.argv.slice(2);
if (files.length === 0) {
  console.error('usage: check-apphosting.mjs <converted json files...>');
  process.exit(64);
}

/** @type {Record<string, {base?: any, overlays: Record<string, any>}>} */
const apps = {};

for (const file of files) {
  const m = path.basename(file).match(/^apps_([a-z0-9-]+)_apphosting(?:\.([a-z0-9_]+))?\.yaml\.json$/);
  if (!m) {
    fail(file, 'unexpected file name');
    continue;
  }
  const [, app, envName] = m;
  const label = `apps/${app}/apphosting${envName ? `.${envName}` : ''}.yaml`;
  let doc;
  try {
    doc = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    fail(label, `not valid YAML/JSON: ${e.message}`);
    continue;
  }
  doc ??= {};
  if (typeof doc !== 'object' || Array.isArray(doc)) {
    fail(label, 'top level must be a mapping');
    continue;
  }
  for (const k of Object.keys(doc)) if (!TOP_KEYS.has(k)) fail(label, `unknown top-level key "${k}"`);

  if (doc.runConfig !== undefined) {
    for (const [k, v] of Object.entries(doc.runConfig)) {
      if (!RUN_KEYS.has(k)) fail(label, `unknown runConfig key "${k}"`);
      else if (k !== 'vpcAccess' && (typeof v !== 'number' || v < 0)) fail(label, `runConfig.${k} must be a non-negative number`);
    }
  }

  const seen = new Set();
  for (const [i, entry] of (doc.env ?? []).entries()) {
    const where = `env[${i}]${entry?.variable ? ` (${entry.variable})` : ''}`;
    if (!entry || typeof entry !== 'object') {
      fail(label, `${where} must be a mapping`);
      continue;
    }
    for (const k of Object.keys(entry)) if (!ENV_KEYS.has(k)) fail(label, `${where}: unknown key "${k}"`);
    const name = entry.variable;
    if (typeof name !== 'string' || !/^[A-Z_][A-Z0-9_]*$/.test(name)) fail(label, `${where}: variable must be an UPPER_SNAKE name`);
    if (seen.has(name)) fail(label, `${where}: duplicate variable`);
    seen.add(name);
    const hasValue = Object.hasOwn(entry, 'value');
    const hasSecret = Object.hasOwn(entry, 'secret');
    if (hasValue === hasSecret) fail(label, `${where}: set exactly one of value or secret`);
    if (hasValue && typeof entry.value !== 'string') fail(label, `${where}: value must be a quoted string`);
    if (hasSecret && (typeof entry.secret !== 'string' || !/^[A-Za-z0-9_-]+(@[0-9]+|@latest)?$/.test(entry.secret)))
      fail(label, `${where}: secret must be a Secret Manager short name, optionally @version`);
    if (hasSecret && name?.startsWith('NEXT_PUBLIC_')) fail(label, `${where}: NEXT_PUBLIC_* is shipped to browsers; never back it with a secret`);
    if (hasValue && !name?.startsWith('NEXT_PUBLIC_') && SECRET_LOOKING.test(name ?? ''))
      fail(label, `${where}: looks like a secret; reference Secret Manager with "secret:" instead of "value:"`);
    if (entry.availability !== undefined) {
      if (!Array.isArray(entry.availability) || entry.availability.length === 0) fail(label, `${where}: availability must be a non-empty list`);
      else for (const a of entry.availability) if (!AVAILABILITY.has(a)) fail(label, `${where}: availability "${a}" is not BUILD or RUNTIME`);
      if (name?.startsWith('NEXT_PUBLIC_') && !entry.availability?.includes?.('BUILD'))
        fail(label, `${where}: NEXT_PUBLIC_* is inlined at build time and needs BUILD availability`);
    }
  }

  apps[app] ??= { overlays: {} };
  if (envName) apps[app].overlays[envName] = doc;
  else apps[app].base = doc;
}

for (const [app, { base, overlays }] of Object.entries(apps)) {
  if (!base) fail(`apps/${app}`, 'apphosting.yaml (base) is missing');
  for (const envName of ['staging', 'production']) {
    const label = `apps/${app}/apphosting.${envName}.yaml`;
    const overlay = overlays[envName];
    if (!overlay) {
      fail(label, 'missing');
      continue;
    }
    const vars = new Map((overlay.env ?? []).map((e) => [e.variable, e]));
    for (const required of OVERLAY_REQUIRED[app] ?? []) if (!vars.has(required)) fail(label, `must define ${required}`);
    const appEnv = vars.get('NEXT_PUBLIC_APP_ENV')?.value;
    if (appEnv !== undefined && appEnv !== envName) fail(label, `NEXT_PUBLIC_APP_ENV is "${appEnv}", expected "${envName}"`);
    const run = { ...(base?.runConfig ?? {}), ...(overlay.runConfig ?? {}) };
    if (run.minInstances !== undefined && run.maxInstances !== undefined && run.minInstances > run.maxInstances)
      fail(label, `merged minInstances (${run.minInstances}) > maxInstances (${run.maxInstances})`);
  }
}

if (errors.length > 0) {
  for (const e of errors) console.error(`error: ${e}`);
  process.exit(1);
}
console.log(`App Hosting config OK (${files.length} files: ${Object.keys(apps).join(', ')})`);
