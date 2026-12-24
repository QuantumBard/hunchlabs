'use client';

import { useSyncExternalStore } from 'react';
import { countdownParts, formatCountdown, formatCutoff } from '@/lib/public-data/format';

const TICK_MS = 30_000;

function subscribe(onTick: () => void): () => void {
  const timer = window.setInterval(onTick, TICK_MS);
  return () => window.clearInterval(timer);
}

/** Changes once per tick, so React re-renders twice a minute at most. */
function getTick(): number {
  return Math.floor(Date.now() / TICK_MS);
}

function getServerTick(): null {
  return null;
}

/**
 * Time left until the batch's real deadline (`closeAt ?? cutoffAt`, Plan 03 §3.6): never a
 * synthetic or resetting timer. The server render shows the exact cutoff; the client adds the
 * time left.
 */
export function Countdown({ deadline, className }: { deadline: string; className?: string }) {
  const tick = useSyncExternalStore(subscribe, getTick, getServerTick);
  const cutoff = formatCutoff(deadline);
  if (tick === null) {
    return <p className={className}>Pre-orders close at {cutoff}.</p>;
  }
  // The tick is the current 30-second window, so the label is at most 30 s behind real time.
  const parts = countdownParts(deadline, tick * TICK_MS);
  if (parts.ended) return <p className={className}>Pre-orders closed at {cutoff}.</p>;
  return (
    <p className={className}>
      <span className="font-label text-label-lg text-cloud tabular-nums">{formatCountdown(parts)}</span> · closes at {cutoff}
    </p>
  );
}
