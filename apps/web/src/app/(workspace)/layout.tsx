import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { NotifyProvider } from '@/hooks/use-notify';

export const metadata: Metadata = {
  title: 'Maker workspace',
  robots: { index: false, follow: false },
};

/** Seller workspace group: private, never indexed; toasts for every page (incl. team). */
export default function WorkspaceGroupLayout({ children }: { children: ReactNode }) {
  return <NotifyProvider>{children}</NotifyProvider>;
}
