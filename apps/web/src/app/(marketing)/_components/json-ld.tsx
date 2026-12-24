/**
 * Structured data (schema.org JSON-LD) for public pages (Plan 03 G12). Server component; the
 * payload must contain public data only. `<` is escaped so the JSON cannot close the script tag.
 */
export function JsonLd({ data }: { data: Record<string, unknown> | Array<Record<string, unknown>> }) {
  const json = JSON.stringify(data).replace(/</g, '\\u003c');
  return <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: json }} />;
}
