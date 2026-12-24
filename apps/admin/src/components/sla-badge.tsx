import { Badge, type BadgeTone } from '@hunchlabs/ui';

import { type SlaState, slaLabel, slaStatus } from '@/lib/sla';

const TONES: Record<SlaState, BadgeTone> = {
  met: 'success',
  'met-late': 'warning',
  'on-track': 'neutral',
  'at-risk': 'warning',
  breached: 'error',
  none: 'neutral',
};

export function SlaBadge(props: { noun?: string; startAt: string; dueAt: string | null; doneAt?: string | null; now: Date }) {
  const status = slaStatus({ startAt: props.startAt, dueAt: props.dueAt, doneAt: props.doneAt ?? null, now: props.now });
  return (
    <Badge tone={TONES[status.state]} dot={status.state === 'breached' || status.state === 'at-risk'}>
      {slaLabel(status, props.noun)}
    </Badge>
  );
}
