/**
 * AWB upload (Plan 02 §7.2): parses the seller's shipments CSV into `bulkShipmentsSchema` rows.
 * Columns (any order, header row required): preorderNumber, carrier, awb, handedOverAt[, trackingUrl].
 * `handedOverAt` accepts ISO 8601, or `YYYY-MM-DD HH:mm` / `YYYY-MM-DD` read as IST.
 */
import { SHIPMENT_CSV_HEADERS, SHIPMENT_CSV_MAX_ROWS, shipmentCsvRowSchema, type ShipmentCsvRow } from '@hunchlabs/contracts';

export interface CsvRowError {
  /** 1-based line number in the file (header = line 1). */
  line: number;
  preorderNumber: string | null;
  message: string;
}

export interface ParsedShipmentsCsv {
  rows: ShipmentCsvRow[];
  errors: CsvRowError[];
}

const REQUIRED = ['preorderNumber', 'carrier', 'awb', 'handedOverAt'] as const;
const IST_OFFSET_MS = 330 * 60 * 1000;

/** Minimal RFC 4180 parser: quoted fields, escaped quotes, CRLF/LF, trailing newline. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = '';
  let quoted = false;
  const input = text.replace(/^﻿/, '');
  for (let i = 0; i < input.length; i += 1) {
    const char = input[i];
    if (quoted) {
      if (char === '"') {
        if (input[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          quoted = false;
        }
      } else {
        field += char;
      }
      continue;
    }
    if (char === '"') quoted = true;
    else if (char === ',') {
      row.push(field);
      field = '';
    } else if (char === '\n' || char === '\r') {
      if (char === '\r' && input[i + 1] === '\n') i += 1;
      row.push(field);
      rows.push(row);
      row = [];
      field = '';
    } else field += char;
  }
  if (field !== '' || row.length > 0) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((cell) => cell.trim() !== ''));
}

/** Normalises a hand-over time to ISO 8601 (UTC). Returns null when unparseable. */
export function normaliseHandedOverAt(value: string): string | null {
  const trimmed = value.trim();
  const local = /^(\d{4})-(\d{2})-(\d{2})(?:[ T](\d{2}):(\d{2}))?$/.exec(trimmed);
  if (local) {
    const [, y, m, d, hh = '12', mm = '00'] = local;
    const ms = Date.UTC(Number(y), Number(m) - 1, Number(d), Number(hh), Number(mm)) - IST_OFFSET_MS;
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  if (/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2}(\.\d+)?)?(Z|[+-]\d{2}:\d{2})$/.test(trimmed)) {
    const ms = Date.parse(trimmed);
    return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
  }
  return null;
}

export function parseShipmentsCsv(text: string): ParsedShipmentsCsv {
  const table = parseCsv(text);
  const errors: CsvRowError[] = [];
  const rows: ShipmentCsvRow[] = [];
  const header = table[0]?.map((cell) => cell.trim()) ?? [];
  const missing = REQUIRED.filter((column) => !header.includes(column));
  if (table.length === 0 || missing.length > 0) {
    return {
      rows,
      errors: [
        {
          line: 1,
          preorderNumber: null,
          message: `The header row must include: ${SHIPMENT_CSV_HEADERS.join(', ')}${missing.length ? ` (missing ${missing.join(', ')})` : ''}.`,
        },
      ],
    };
  }
  const index = Object.fromEntries(SHIPMENT_CSV_HEADERS.map((column) => [column, header.indexOf(column)])) as Record<
    (typeof SHIPMENT_CSV_HEADERS)[number],
    number
  >;
  const body = table.slice(1);
  if (body.length > SHIPMENT_CSV_MAX_ROWS) {
    errors.push({ line: 1, preorderNumber: null, message: `At most ${SHIPMENT_CSV_MAX_ROWS} rows per upload.` });
    return { rows, errors };
  }
  const seen = new Map<string, number>();
  body.forEach((cells, offset) => {
    const line = offset + 2;
    const cell = (column: (typeof SHIPMENT_CSV_HEADERS)[number]) => (index[column] >= 0 ? (cells[index[column]] ?? '').trim() : '');
    const preorderNumber = cell('preorderNumber');
    const handedOverAt = normaliseHandedOverAt(cell('handedOverAt'));
    if (!handedOverAt) {
      errors.push({ line, preorderNumber: preorderNumber || null, message: 'handedOverAt must be a date like 2027-03-05 14:30 (IST).' });
      return;
    }
    const trackingUrl = cell('trackingUrl');
    const candidate = {
      preorderNumber,
      carrier: cell('carrier'),
      awb: cell('awb'),
      handedOverAt,
      ...(trackingUrl ? { trackingUrl } : {}),
    };
    const parsed = shipmentCsvRowSchema.safeParse(candidate);
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      errors.push({
        line,
        preorderNumber: preorderNumber || null,
        message: issue ? `${issue.path.join('.') || 'row'}: ${issue.message}` : 'Invalid row.',
      });
      return;
    }
    const firstLine = seen.get(parsed.data.preorderNumber);
    if (firstLine !== undefined) {
      errors.push({ line, preorderNumber, message: `Duplicate of line ${firstLine}.` });
      return;
    }
    seen.set(parsed.data.preorderNumber, line);
    rows.push(parsed.data);
  });
  return { rows, errors };
}

/** Template the seller downloads (header + one example row). */
export function shipmentsCsvTemplate(preorderNumbers: readonly string[] = []): string {
  const lines = [SHIPMENT_CSV_HEADERS.join(',')];
  for (const number of preorderNumbers) lines.push(`${number},,,,`);
  return `${lines.join('\n')}\n`;
}
