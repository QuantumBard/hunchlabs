import { notFound } from 'next/navigation';
import { CheckoutFlow } from '@/components/buyer/checkout/checkout-flow';
import { isPublicCode } from '@/lib/public-data';

interface PageProps {
  params: Promise<{ code: string }>;
}

/** `/checkout/{code}` (Plan 02 §11.5, Plan 03 G23): three screens, phone OTP inline, total before payment. */
export default async function CheckoutPage({ params }: PageProps) {
  const { code } = await params;
  if (!isPublicCode(code)) notFound();
  return <CheckoutFlow code={code} />;
}
