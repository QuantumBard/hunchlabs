'use client';

import { useState } from 'react';
import { hasErrorCode, type Paginated } from '@hunchlabs/api-client';
import type { BatchDetailDto, BulkShipmentsResult, DispatchManifestDto, ManifestExportDto, ShipmentDto } from '@hunchlabs/contracts';
import { Button, CheckboxField, FileDropzone, Modal, StatusBadge } from '@hunchlabs/ui';
import { useApiQuery } from '@/hooks/use-api-query';
import { useNotify } from '@/hooks/use-notify';
import { useSellerOrg } from '@/hooks/use-seller-org';
import { useStepUp } from '@/hooks/use-step-up';
import { formatIstDateTime } from '@/lib/public-data/format';
import { parseShipmentsCsv, shipmentsCsvTemplate, type CsvRowError } from '../../model/shipments-csv';
import { DataTable, Facts, Notice, QueryState, Section, useAction } from '../../ui';

const MANIFEST_STATUSES = new Set(['IN_PRODUCTION', 'DISPATCHING', 'DISPATCHED', 'DELIVERED', 'SETTLED']);
const EXPORT_POLL_MS = 2_000;
const EXPORT_POLL_LIMIT = 30;

function downloadText(fileName: string, text: string) {
  const url = URL.createObjectURL(new Blob([text], { type: 'text/csv;charset=utf-8' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function wait(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Dispatch (Plan 02 §7): manifest, locked export with full addresses (re-verified), AWB upload. */
export function DispatchPanel({ batch, onChanged }: { batch: BatchDetailDto; onChanged: () => void }) {
  const { api, can, orgSlug } = useSellerOrg();
  const { notify } = useNotify();
  const stepUp = useStepUp();
  const build = useAction();
  const lock = useAction();
  const exporter = useAction();
  const uploader = useAction();
  const [lockOpen, setLockOpen] = useState(false);
  const [lockConfirmed, setLockConfirmed] = useState(false);
  const [csvErrors, setCsvErrors] = useState<CsvRowError[]>([]);
  const [uploadResult, setUploadResult] = useState<BulkShipmentsResult | null>(null);
  const [shipmentsCursor, setShipmentsCursor] = useState<string | null>(null);
  const visible = MANIFEST_STATUSES.has(batch.status) && can('dispatch:manage');

  const manifest = useApiQuery<DispatchManifestDto | null>(visible ? `manifest:${orgSlug}:${batch.id}` : null, (signal) =>
    api.dispatch.manifest(batch.id, { signal }).catch((error: unknown) => {
      if (hasErrorCode(error, 'NOT_FOUND')) return null;
      throw error;
    }),
  );
  const manifestId = manifest.data?.id ?? null;
  const shipments = useApiQuery<Paginated<ShipmentDto>>(manifestId ? `shipments:${manifestId}:${shipmentsCursor ?? ''}` : null, (signal) =>
    api.dispatch.shipments(manifestId!, { limit: 50, ...(shipmentsCursor ? { cursor: shipmentsCursor } : {}) }, { signal }),
  );

  if (!visible) return null;

  async function onBuild() {
    const result = await build.run(() => api.dispatch.buildManifest(batch.id));
    if (result.ok) {
      manifest.setData(result.value);
      notify('Manifest ready. Check the totals, then lock it to see full addresses.');
    }
  }

  async function onLock() {
    if (!manifestId) return;
    const result = await lock.run(() => api.dispatch.lockManifest(manifestId, { confirm: true }));
    if (result.ok) {
      manifest.setData(result.value);
      setLockOpen(false);
      notify('Manifest locked.');
      onChanged();
    }
  }

  async function onExport() {
    if (!manifestId) return;
    const result = await exporter.run(async () => {
      const started = await stepUp.guard('download buyer addresses', () => api.dispatch.requestExport(manifestId, 'csv'));
      if (!started) return null;
      let current: ManifestExportDto = started;
      for (let attempt = 0; current.status === 'QUEUED' && attempt < EXPORT_POLL_LIMIT; attempt += 1) {
        await wait(EXPORT_POLL_MS);
        current = await api.dispatch.exportStatus(manifestId, current.exportId);
      }
      if (current.status === 'FAILED') throw new Error('The export failed. Try again.');
      if (current.status !== 'READY' || !current.downloadUrl) throw new Error('The export is taking longer than usual. Try again in a minute.');
      return current;
    });
    if (result.ok && result.value?.downloadUrl) {
      window.location.assign(result.value.downloadUrl);
      notify('Download started. The link expires shortly and this download is logged.');
    }
  }

  async function onCsv(files: File[]) {
    const file = files[0];
    if (!file || !manifestId) return;
    setUploadResult(null);
    const parsed = parseShipmentsCsv(await file.text());
    setCsvErrors(parsed.errors);
    if (parsed.errors.length || parsed.rows.length === 0) return;
    const result = await uploader.run(() => api.dispatch.bulkShipments(manifestId, { rows: parsed.rows }));
    if (result.ok) {
      setUploadResult(result.value);
      notify(`${result.value.accepted} shipment(s) saved.`);
      shipments.reload();
      manifest.reload();
      onChanged();
    }
  }

  return (
    <Section title="Dispatch" description="Build the manifest when production is done, lock it, then download addresses and upload tracking numbers.">
      <QueryState query={manifest} loadingLabel="Loading manifest">
        {(data) =>
          data === null ? (
            <div className="flex flex-col gap-gutter-sm">
              <p className="font-body text-body-md text-muted">No manifest yet.</p>
              <Notice error={build.error} />
              <div>
                <Button loading={build.pending} onClick={() => void onBuild()}>
                  Build manifest
                </Button>
              </div>
            </div>
          ) : (
            <div className="flex flex-col gap-gutter-md">
              <div className="flex flex-wrap items-center gap-gutter-sm">
                <StatusBadge kind="manifest" status={data.status} />
                {data.lockedAt ? <span className="font-label text-label-sm text-muted">Locked {formatIstDateTime(data.lockedAt)}</span> : null}
              </div>
              <Facts
                items={[
                  { label: 'Orders', value: data.totalOrders },
                  { label: 'Shipped', value: data.shippedOrders },
                  { label: 'Delivered', value: data.deliveredOrders },
                ]}
              />
              <DataTable
                caption="By zone"
                columns={['Zone', 'Orders', 'Units', 'Weight', 'Items by tier']}
                rows={data.zoneSummary.map((zone) => ({
                  key: zone.zoneCode,
                  cells: [
                    batch.terms?.zones.find((z) => z.code === zone.zoneCode)?.label ?? zone.zoneCode,
                    zone.orders,
                    zone.baseUnits,
                    `${(zone.weightGrams / 1000).toLocaleString('en-IN', { maximumFractionDigits: 1 })} kg`,
                    Object.entries(zone.itemsByTier)
                      .map(([tier, items]) => `${tier}: ${items}`)
                      .join(', '),
                  ],
                }))}
              />
              <div className="flex flex-wrap gap-gutter-sm">
                {data.status === 'DRAFT' ? (
                  <Button variant="secondary" onClick={() => setLockOpen(true)}>
                    Lock manifest
                  </Button>
                ) : null}
                {data.status !== 'DRAFT' && can('dispatch:export') ? (
                  <Button variant="secondary" loading={exporter.pending} onClick={() => void onExport()}>
                    Download addresses (CSV)
                  </Button>
                ) : null}
                {data.status !== 'DRAFT' ? (
                  <Button variant="ghost" onClick={() => downloadText(`shipments-batch-${batch.number}.csv`, shipmentsCsvTemplate())}>
                    Tracking CSV template
                  </Button>
                ) : null}
              </div>
              <Notice error={exporter.error} />
              {data.status !== 'DRAFT' ? (
                <div className="flex flex-col gap-gutter-sm">
                  <FileDropzone
                    label="Upload tracking numbers (CSV)"
                    hint="Columns: preorderNumber, carrier, awb, handedOverAt, trackingUrl (optional). Dates as YYYY-MM-DD HH:mm in IST."
                    accept=".csv,text/csv"
                    disabled={uploader.pending}
                    status={uploader.pending ? 'uploading' : 'idle'}
                    onFiles={(files) => void onCsv(files)}
                  />
                  {csvErrors.length ? (
                    <Notice>
                      Fix these rows and upload again:
                      <ul className="mt-gutter-xs list-disc pl-5">
                        {csvErrors.slice(0, 20).map((error) => (
                          <li key={`${error.line}-${error.message}`}>
                            Line {error.line}
                            {error.preorderNumber ? ` (${error.preorderNumber})` : ''}: {error.message}
                          </li>
                        ))}
                      </ul>
                      {csvErrors.length > 20 ? <span>…and {csvErrors.length - 20} more.</span> : null}
                    </Notice>
                  ) : null}
                  {uploadResult && uploadResult.rejected.length ? (
                    <Notice tone="warning">
                      {uploadResult.accepted} saved, {uploadResult.rejected.length} rejected:
                      <ul className="mt-gutter-xs list-disc pl-5">
                        {uploadResult.rejected.slice(0, 20).map((row) => (
                          <li key={`${row.row}-${row.preorderNumber}`}>
                            Row {row.row} ({row.preorderNumber}): {row.error}
                          </li>
                        ))}
                      </ul>
                    </Notice>
                  ) : null}
                  <Notice error={uploader.error} />
                </div>
              ) : null}
              {manifestId ? (
                <QueryState query={shipments} loadingLabel="Loading shipments">
                  {(page) => (
                    <div className="flex flex-col gap-gutter-sm">
                      <DataTable
                        caption="Shipments"
                        columns={['Pre-order', 'Carrier', 'AWB', 'Status', 'Handed over']}
                        empty="No tracking numbers uploaded yet."
                        rows={page.items.map((shipment) => ({
                          key: shipment.id,
                          cells: [
                            shipment.preorderNumber,
                            shipment.carrier,
                            shipment.trackingUrl && shipment.awb ? (
                              <a key="a" href={shipment.trackingUrl} target="_blank" rel="noreferrer" className="text-accent-red hover:underline">
                                {shipment.awb}
                              </a>
                            ) : (
                              (shipment.awb ?? '—')
                            ),
                            <StatusBadge key="s" kind="shipment" status={shipment.status} />,
                            shipment.handedOverAt ? formatIstDateTime(shipment.handedOverAt) : '—',
                          ],
                        }))}
                      />
                      {page.page.hasMore && page.page.nextCursor ? (
                        <div>
                          <Button size="sm" variant="secondary" onClick={() => setShipmentsCursor(page.page.nextCursor)}>
                            Next page
                          </Button>
                        </div>
                      ) : null}
                    </div>
                  )}
                </QueryState>
              ) : null}
            </div>
          )
        }
      </QueryState>
      <Modal open={lockOpen} onClose={() => setLockOpen(false)} title="Lock the manifest" maxWidthClass="max-w-lg">
        <div className="flex flex-col gap-gutter-md">
          <p className="font-body text-body-md text-muted">
            Locking fixes the list of orders to ship. Full buyer names and addresses become available for printing labels, and every download is logged.
          </p>
          <CheckboxField id="lock-confirm" checked={lockConfirmed} onChange={(e) => setLockConfirmed(e.target.checked)} label="The order totals look right. Lock the manifest." />
          <Notice error={lock.error} />
          <div className="flex gap-gutter-sm">
            <Button disabled={!lockConfirmed} loading={lock.pending} onClick={() => void onLock()}>
              Lock manifest
            </Button>
            <Button variant="ghost" onClick={() => setLockOpen(false)}>
              Back
            </Button>
          </div>
        </div>
      </Modal>
      {stepUp.dialog}
    </Section>
  );
}
