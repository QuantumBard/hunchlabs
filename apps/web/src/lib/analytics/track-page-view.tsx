'use client';

import { useEffect } from 'react';

import { type PageType, trackClientEvent } from './client';

/**
 * Client island for public pages: the first tracker call captures first-party attribution
 * (cacheable pages never get `Set-Cookie` from the middleware), then `page.viewed` is sent with
 * ids only (Plan 03 §9.2).
 */
export function TrackPageView({ pageType, pageId }: { pageType: PageType; pageId?: string }) {
  useEffect(() => {
    trackClientEvent({ name: 'page.viewed', properties: pageId ? { pageType, pageId } : { pageType } });
  }, [pageType, pageId]);
  return null;
}
