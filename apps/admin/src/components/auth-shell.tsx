import { BrandMark } from '@hunchlabs/ui';
import type { ReactNode } from 'react';

export function AuthShell({ title, description, children }: { title: string; description?: string; children: ReactNode }) {
  return (
    <main className="flex min-h-screen items-center justify-center p-gutter-lg">
      <div className="flex w-full max-w-md flex-col gap-gutter-lg rounded-md border border-slate bg-carbon/80 p-gutter-xl">
        <BrandMark tag="Admin" />
        <div className="flex flex-col gap-gutter-xs">
          <h1 className="font-headline text-headline-md text-cloud">{title}</h1>
          {description ? <p className="text-body-md text-muted">{description}</p> : null}
        </div>
        {children}
      </div>
    </main>
  );
}

export function SignOutButton() {
  return (
    <form action="/auth/sign-out" method="post">
      <button type="submit" className="rounded-md border border-slate px-gutter-md py-gutter-xs font-label text-label-sm text-cloud hover:bg-slate/60">
        Sign out
      </button>
    </form>
  );
}
