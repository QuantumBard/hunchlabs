import { HUNCHLABS_COLORS as C } from '@hunchlabs/design-tokens';

import type { BatchCardModel } from './card-model';

/** Card layouts for `next/og` (inline styles only: the renderer supports a CSS subset). */

function Wordmark() {
  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 14 }}>
      <div style={{ width: 22, height: 22, borderRadius: 6, background: C.signalRed }} />
      <div style={{ fontSize: 30, fontWeight: 700, color: C.cloud, letterSpacing: -0.5 }}>HunchLabs</div>
    </div>
  );
}

export function SiteCard({ headline, subline, footnote }: { headline: string; subline: string; footnote: string }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        flexDirection: 'column',
        justifyContent: 'space-between',
        padding: '64px 72px',
        background: C.obsidian,
        borderTop: `10px solid ${C.signalRed}`,
        fontFamily: 'sans-serif',
      }}
    >
      <Wordmark />
      <div style={{ display: 'flex', flexDirection: 'column', gap: 22 }}>
        <div style={{ fontSize: 68, fontWeight: 700, lineHeight: 1.08, color: C.cloud, letterSpacing: -1.5, maxWidth: 960 }}>{headline}</div>
        <div style={{ fontSize: 32, lineHeight: 1.3, color: C.muted, maxWidth: 920 }}>{subline}</div>
      </div>
      <div style={{ display: 'flex', fontSize: 24, color: C.muted }}>{footnote}</div>
    </div>
  );
}

export function BatchCard({ model, image }: { model: BatchCardModel; image: string | null }) {
  return (
    <div
      style={{
        width: '100%',
        height: '100%',
        display: 'flex',
        background: C.obsidian,
        borderTop: `10px solid ${C.signalRed}`,
        fontFamily: 'sans-serif',
      }}
    >
      <div style={{ flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: '52px 56px' }}>
        <Wordmark />
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          <div style={{ display: 'flex', fontSize: 28, color: C.accentRed }}>{model.brand}</div>
          <div style={{ display: 'flex', fontSize: 54, fontWeight: 700, lineHeight: 1.1, color: C.cloud, letterSpacing: -1 }}>{model.title}</div>
          <div style={{ display: 'flex', fontSize: 26, color: C.muted }}>{model.status}</div>
        </div>
        <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
          {model.progressLabel ? (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
              <div style={{ display: 'flex', fontSize: 30, fontWeight: 700, color: C.cloud }}>{model.progressLabel}</div>
              {model.progressBucketPct !== null ? (
                <div style={{ display: 'flex', width: '100%', height: 14, borderRadius: 7, background: C.slate }}>
                  <div style={{ display: 'flex', width: `${model.progressBucketPct}%`, height: 14, borderRadius: 7, background: C.signalRed }} />
                </div>
              ) : null}
            </div>
          ) : null}
          {model.dateLine ? <div style={{ display: 'flex', fontSize: 26, color: C.cloud }}>{model.dateLine}</div> : null}
          <div style={{ display: 'flex', fontSize: 20, color: C.muted }}>{`${model.asOf} · Automatic full refund if the batch goal isn't met.`}</div>
        </div>
      </div>
      {image ? (
        <div style={{ width: 460, height: '100%', display: 'flex', position: 'relative' }}>
          <img src={image} alt="" width={460} height={620} style={{ width: 460, height: 620, objectFit: 'cover' }} />
          {model.renderLabel ? (
            <div
              style={{
                position: 'absolute',
                left: 16,
                bottom: 16,
                display: 'flex',
                padding: '6px 14px',
                borderRadius: 999,
                background: 'rgba(8,9,11,0.85)',
                color: C.cloud,
                fontSize: 18,
              }}
            >
              {model.renderLabel}
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
