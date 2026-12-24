'use client';

import { useState } from 'react';
import { Card } from '@hunchlabs/ui';

export interface Stage {
  id: number;
  title: string;
  shortDesc: string;
  detailTitle: string;
  detailBody: string;
  output: string;
}

/** Client island: pick a stage to read its detail. All copy comes from the server page. */
export function StageExplorer({ stages }: { stages: ReadonlyArray<Stage> }) {
  const [activeIndex, setActiveIndex] = useState(0);
  const current = stages[activeIndex] ?? stages[0];
  if (!current) return null;

  return (
    <div className="flex flex-col gap-gutter-xl">
      <div className="relative">
        <div className="hidden lg:block absolute top-6 left-6 right-6 h-px bg-slate" aria-hidden="true" />
        <div className="grid grid-cols-1 lg:grid-cols-5 gap-gutter-lg relative">
          {stages.map((stage, index) => {
            const active = index === activeIndex;
            return (
              <button
                key={stage.id}
                type="button"
                onClick={() => setActiveIndex(index)}
                aria-pressed={active}
                aria-controls="stage-detail"
                className={`text-left group flex lg:flex-col items-start gap-gutter-md rounded-md bg-carbon/90 backdrop-blur-md border p-gutter-md transition-colors duration-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red ${
                  active ? 'border-accent-red/70 red-edge-top' : 'border-slate hover:border-muted'
                }`}
              >
                <span
                  className={`relative z-10 shrink-0 w-10 h-10 rounded-full flex items-center justify-center font-label text-label-lg tabular-nums ${
                    active ? 'bg-dark-primary text-dark-on-primary' : 'bg-obsidian border border-signal-red text-cloud'
                  }`}
                >
                  {stage.id}
                </span>
                <span className="flex flex-col gap-gutter-xs">
                  <span className="font-title text-title-md text-cloud">{stage.title}</span>
                  <span className="font-body text-body-md text-muted">{stage.shortDesc}</span>
                </span>
              </button>
            );
          })}
        </div>
      </div>

      <Card
        id="stage-detail"
        variant="glass"
        redEdge
        aria-live="polite"
        className="grid grid-cols-1 md:grid-cols-12 gap-gutter-lg items-center"
      >
        <div className="md:col-span-8 flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">Step {current.id}</span>
          <h3 className="font-title text-title-lg text-cloud">{current.detailTitle}</h3>
          <p className="font-body text-body-md text-muted">{current.detailBody}</p>
        </div>
        <div className="md:col-span-4 rounded-sm bg-obsidian border border-slate p-gutter-md flex flex-col gap-gutter-xs">
          <span className="font-label text-label-sm text-muted">What you have after this step</span>
          <span className="font-title text-title-md text-cloud">{current.output}</span>
        </div>
      </Card>
    </div>
  );
}
