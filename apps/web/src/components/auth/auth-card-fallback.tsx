import { Card } from '@hunchlabs/ui';

/** Suspense fallback for auth pages that read the URL on the client. */
export function AuthCardFallback({ label = 'Loading…' }: { label?: string }) {
  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl">
      <div className="py-gutter-lg text-center font-body text-body-md text-muted" aria-busy="true">
        {label}
      </div>
    </Card>
  );
}
