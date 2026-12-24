import Link from 'next/link';

import { activeSection, groupNav, type NavItem } from '@/lib/nav';

/** Role-filtered navigation (the caller passes `visibleNav(permissions)`). */
export function NavLinks({ items, pathname }: { items: readonly NavItem[]; pathname: string | null }) {
  const active = activeSection(pathname, items);
  return (
    <nav aria-label="Console sections" className="flex flex-col gap-gutter-md">
      {groupNav(items).map(({ group, items: groupItems }) => (
        <div key={group} className="flex flex-col gap-gutter-xs">
          <p className="px-gutter-sm font-label text-label-sm uppercase tracking-wider text-muted">{group}</p>
          {groupItems.map((item) => (
            <Link
              key={item.href}
              href={item.href}
              aria-current={item.href === active ? 'page' : undefined}
              className={
                item.href === active
                  ? 'rounded-md bg-slate/70 px-gutter-sm py-gutter-xs text-body-md text-cloud'
                  : 'rounded-md px-gutter-sm py-gutter-xs text-body-md text-muted hover:bg-carbon hover:text-cloud'
              }
            >
              {item.label}
            </Link>
          ))}
        </div>
      ))}
    </nav>
  );
}
