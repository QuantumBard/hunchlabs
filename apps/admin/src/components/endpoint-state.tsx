import { StatePanel } from '@hunchlabs/ui';

import type { LoadError } from '@/lib/api/errors';

/** Renders a failed read. "Endpoint not available" means the API does not serve the route yet. */
export function EndpointState({ error, subject = 'this data' }: { error: LoadError; subject?: string }) {
  switch (error.kind) {
    case 'missing-endpoint':
      return (
        <StatePanel
          kind="maintenance"
          title="Endpoint not available yet"
          description={`The API does not serve ${error.route} yet. This screen is built against the contract and starts working when the endpoint ships.`}
          requestId={error.requestId ?? undefined}
        />
      );
    case 'forbidden':
      return <StatePanel kind="permission" title="Not permitted" description={`Your platform role cannot read ${subject}. ${error.message}`} requestId={error.requestId ?? undefined} />;
    case 'not-found':
      return <StatePanel kind="empty" title="Not found" description={error.message} requestId={error.requestId ?? undefined} />;
    case 'unavailable':
      return <StatePanel kind="offline" title="API unavailable" description="The HunchLabs API did not answer. Try again in a moment." requestId={error.requestId ?? undefined} />;
    case 'step-up':
      return <StatePanel kind="permission" title="Fresh verification needed" description={error.message} requestId={error.requestId ?? undefined} />;
    default:
      return <StatePanel kind="error" title="Could not load" description={error.message} requestId={error.requestId ?? undefined} />;
  }
}

export function NoAccess({ section }: { section: string }) {
  return (
    <StatePanel
      kind="permission"
      title="No access to this section"
      description={`Your platform role does not include ${section}. Ask a SUPER_ADMIN if you need it.`}
      actionHref="/"
      actionLabel="Back to overview"
    />
  );
}
