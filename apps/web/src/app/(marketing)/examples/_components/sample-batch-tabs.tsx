'use client';

import type { ReactNode } from 'react';
import { useState } from 'react';
import { Tabs } from '@hunchlabs/ui';

export interface SampleBatchPanel {
  id: string;
  label: string;
  content: ReactNode;
}

/** Client island: switches between server-rendered panels of the sample batch page. */
export function SampleBatchTabs({ panels }: { panels: ReadonlyArray<SampleBatchPanel> }) {
  const [active, setActive] = useState<string>(panels[0]?.id ?? '');
  const current = panels.find((panel) => panel.id === active) ?? panels[0];

  return (
    <div className="flex flex-col gap-gutter-lg">
      <Tabs
        ariaLabel="Sample batch page sections"
        value={active}
        onChange={setActive}
        items={panels.map((panel) => ({ id: panel.id, label: panel.label }))}
      />
      <div role="tabpanel" aria-label={current?.label}>
        {current?.content}
      </div>
    </div>
  );
}
