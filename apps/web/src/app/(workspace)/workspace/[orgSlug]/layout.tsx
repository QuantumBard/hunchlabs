import type { ReactNode } from 'react';
import { SellerOrgProvider } from '@/hooks/use-seller-org';

export default async function SellerOrgLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ orgSlug: string }>;
}) {
  const { orgSlug } = await params;
  return <SellerOrgProvider orgSlug={orgSlug}>{children}</SellerOrgProvider>;
}
