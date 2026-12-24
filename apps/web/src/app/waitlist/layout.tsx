import type { ReactNode } from 'react';

import { MarketingShell } from '@/components/marketing-shell';

/** The waitlist sits outside the (marketing) group but shares its server-rendered shell. */
export default function WaitlistLayout({ children }: { children: ReactNode }) {
  return <MarketingShell>{children}</MarketingShell>;
}
