import type { Metadata } from 'next';
import Link from 'next/link';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { Button, Card } from '@hunchlabs/ui';
import { readInviteToken, readLastOrgSlug } from '@/lib/session/cookies';
import { resolvePostAuthRoute, signInHref, type MeFailure } from '@/lib/session/post-auth-router';
import { getServerMe } from '@/lib/session/server';

export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Signing you in', robots: { index: false } };

type SearchParams = Record<string, string | string[] | undefined>;

function first(value: string | string[] | undefined): string | null {
  return (Array.isArray(value) ? value[0] : value) ?? null;
}

const COPY: Record<MeFailure, { title: string; body: string }> = {
  unreachable: {
    title: 'We couldn’t load your account',
    body: 'You’re signed in, but HunchLabs didn’t respond. Try again in a moment.',
  },
  session_rejected: {
    title: 'Please sign in again',
    body: 'We couldn’t confirm your session. Sign in again to continue.',
  },
  account_suspended: {
    title: 'This account is suspended',
    body: 'Contact HunchLabs support from the Help page if you think this is a mistake.',
  },
};

/** Post-auth router (Plan 01 §5.1): decides on the server and redirects; renders only on failure. */
export default async function ContinuePage({ searchParams }: { searchParams: Promise<SearchParams> }) {
  const params = await searchParams;
  const cookieStore = await cookies();
  const result = await getServerMe();

  let meFailure: MeFailure | null = null;
  if (result.status === 'error') {
    const { error } = result;
    meFailure =
      error.code === 'ACCOUNT_SUSPENDED'
        ? 'account_suspended'
        : error.status === 401
          ? 'session_rejected'
          : 'unreachable';
  }

  const redirectParam = first(params.redirect);
  const decision = resolvePostAuthRoute({
    signedIn: result.status !== 'signed_out',
    me: result.status === 'ok' ? result.me : null,
    meFailure,
    redirect: redirectParam,
    intent: first(params.intent),
    inviteToken: readInviteToken(cookieStore),
    lastOrgSlug: readLastOrgSlug(cookieStore),
  });

  if (decision.kind === 'redirect') redirect(decision.to);

  const copy = COPY[decision.failure];
  const requestId = result.status === 'error' ? result.error.requestId : null;

  return (
    <Card variant="elevated" redEdge className="p-gutter-lg md:p-gutter-xl flex flex-col gap-gutter-md">
      <h1 className="font-headline text-headline-md text-cloud">{copy.title}</h1>
      <p className="font-body text-body-md text-muted">{copy.body}</p>
      {requestId ? <p className="font-label text-label-sm text-muted">Reference: {requestId}</p> : null}
      <div className="flex flex-wrap items-center gap-gutter-sm">
        {decision.failure === 'unreachable' ? (
          <Link
            href={decision.retryHref}
            className="inline-flex items-center justify-center min-h-[44px] rounded-full bg-dark-primary text-dark-on-primary px-gutter-lg font-label text-label-lg hover:bg-signal-red"
          >
            Try again
          </Link>
        ) : null}
        <form method="post" action="/auth/signout">
          <input type="hidden" name="scope" value="local" />
          <input
            type="hidden"
            name="next"
            value={decision.failure === 'session_rejected' ? signInHref({ redirect: redirectParam }) : '/'}
          />
          <Button type="submit" variant={decision.failure === 'unreachable' ? 'ghost' : 'primary'}>
            {decision.failure === 'session_rejected' ? 'Sign in again' : 'Sign out'}
          </Button>
        </form>
      </div>
    </Card>
  );
}
