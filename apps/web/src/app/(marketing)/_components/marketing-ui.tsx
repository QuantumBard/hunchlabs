import type { ReactNode } from 'react';
import Link from 'next/link';

/** Shared presentational pieces for marketing pages (server components, no state). */

const CTA_BASE =
  'inline-flex items-center justify-center gap-gutter-sm rounded-full px-gutter-lg py-3 font-label text-label-lg transition-colors duration-state-change ease-state-change focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red';

const CTA_VARIANTS = {
  primary: `${CTA_BASE} bg-dark-primary text-dark-on-primary hover:bg-signal-red`,
  secondary: `${CTA_BASE} border border-slate bg-carbon/80 text-cloud hover:border-muted hover:bg-slate/60`,
  text: 'inline-flex items-center gap-gutter-xs rounded-full px-gutter-sm py-3 font-label text-label-lg text-accent-red hover:text-cloud focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-accent-red',
} as const;

export function CtaLink({
  href,
  variant = 'primary',
  children,
}: {
  href: string;
  variant?: keyof typeof CTA_VARIANTS;
  children: ReactNode;
}) {
  return (
    <Link href={href} className={CTA_VARIANTS[variant]}>
      {children}
    </Link>
  );
}

export function SectionHeader({
  eyebrow,
  title,
  intro,
  id,
}: {
  eyebrow: string;
  title: string;
  intro?: ReactNode;
  id?: string;
}) {
  return (
    <div className="flex flex-col gap-gutter-sm max-w-2xl">
      <span className="font-label text-label-sm text-accent-red uppercase tracking-wider">{eyebrow}</span>
      <h2 id={id} className="font-headline text-headline-lg-mobile md:text-headline-lg text-cloud text-balance">
        {title}
      </h2>
      {intro ? <p className="font-body text-body-lg text-muted">{intro}</p> : null}
    </div>
  );
}

export function Section({
  children,
  tinted = false,
  id,
  labelledBy,
}: {
  children: ReactNode;
  tinted?: boolean;
  id?: string;
  labelledBy?: string;
}) {
  return (
    <section
      id={id}
      aria-labelledby={labelledBy}
      className={`border-t border-slate ${tinted ? 'bg-carbon/40' : ''} py-section-lg px-gutter-md md:px-gutter-xl`}
    >
      <div className="max-w-[1440px] mx-auto flex flex-col gap-gutter-xl">{children}</div>
    </section>
  );
}

/** Small caption for images that may not be real product photography (ASCI, Plan 03 §10.3). */
export function IllustrativeCaption({ children = 'Illustrative image' }: { children?: ReactNode }) {
  return (
    <span className="absolute bottom-2 left-2 rounded-full bg-obsidian/85 border border-slate px-2.5 py-0.5 font-label text-label-sm text-muted">
      {children}
    </span>
  );
}
