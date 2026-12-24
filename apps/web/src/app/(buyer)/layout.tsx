import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { NotifyProvider } from '@/hooks/use-notify';

export const metadata: Metadata = {
  title: 'My pre-orders',
  robots: { index: false, follow: false },
};

export default function BuyerGroupLayout({ children }: { children: ReactNode }) {
  return <NotifyProvider>{children}</NotifyProvider>;
}
