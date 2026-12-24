'use client';

import { usePathname } from 'next/navigation';

import { NavLinks } from './nav-links';
import type { NavItem } from '@/lib/nav';

export function ConsoleNav({ items }: { items: readonly NavItem[] }) {
  return <NavLinks items={items} pathname={usePathname()} />;
}
