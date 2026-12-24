'use client';

import { useState } from 'react';
import { Badge, Tabs } from '@hunchlabs/ui';

import type { CategoryAvailability } from '../../_lib/site';

export interface CategoryCard {
  id: string;
  title: string;
  examples: string;
  availability: CategoryAvailability;
  availabilityLabel: string;
  note: string;
  image: string;
  imageAlt: string;
  exampleBatch: string;
}

type Filter = 'all' | 'open' | 'next';

const FILTERS: ReadonlyArray<{ id: Filter; label: string }> = [
  { id: 'all', label: 'All categories' },
  { id: 'open', label: 'Open in the pilot' },
  { id: 'next', label: 'Coming next' },
];

function matches(filter: Filter, availability: CategoryAvailability): boolean {
  if (filter === 'all') return true;
  return filter === 'open' ? availability === 'pilot' : availability !== 'pilot';
}

/** Client island: filter the category cards by availability. */
export function CategoryBrowser({ categories }: { categories: ReadonlyArray<CategoryCard> }) {
  const [filter, setFilter] = useState<Filter>('all');
  const visible = categories.filter((category) => matches(filter, category.availability));

  return (
    <div className="flex flex-col gap-gutter-lg">
      <Tabs
        ariaLabel="Filter categories by availability"
        value={filter}
        onChange={setFilter}
        items={FILTERS.map((item) => ({
          ...item,
          count: categories.filter((category) => matches(item.id, category.availability)).length,
        }))}
      />
      <div className="grid grid-cols-1 md:grid-cols-2 gap-gutter-lg">
        {visible.map((category) => (
          <article
            key={category.id}
            id={category.id}
            className="scroll-mt-28 rounded-md bg-carbon border border-slate overflow-hidden flex flex-col sm:flex-row"
          >
            <div className="relative sm:w-2/5 shrink-0">
              <img src={category.image} alt={category.imageAlt} className="w-full h-48 sm:h-full object-cover" />
              <span className="absolute bottom-2 left-2 rounded-full bg-obsidian/85 border border-slate px-2.5 py-0.5 font-label text-label-sm text-muted">
                Illustrative image
              </span>
            </div>
            <div className="p-gutter-lg flex flex-col gap-gutter-sm">
              <Badge tone={category.availability === 'pilot' ? 'primary' : 'neutral'} className="self-start">
                {category.availabilityLabel}
              </Badge>
              <h3 className="font-title text-title-lg text-cloud">{category.title}</h3>
              <p className="font-label text-label-sm text-muted">{category.examples}</p>
              <p className="font-body text-body-md text-muted">{category.note}</p>
              <p className="font-body text-body-md text-cloud border-t border-slate pt-gutter-sm">{category.exampleBatch}</p>
            </div>
          </article>
        ))}
      </div>
    </div>
  );
}
