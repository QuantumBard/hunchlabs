import type { ReactNode } from 'react';

import { MarketingShell } from '@/components/marketing-shell';

/** Every public marketing page shares the server-rendered shell. Pages must not wrap themselves. */
export default function MarketingLayout({ children }: { children: ReactNode }) {
  return <MarketingShell>{children}</MarketingShell>;
}
