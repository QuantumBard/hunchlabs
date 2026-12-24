'use client';

import { useEffect } from 'react';

import { logExperimentExposure } from './client';

/**
 * Logs `experiment.exposed` when a component renders a server-evaluated variant (Plan 01 §15.6:
 * variants are decided server-side and passed down; this only records the exposure).
 */
export function useExperimentExposure(flag: string, variant: string | null | undefined): void {
  useEffect(() => {
    if (variant) logExperimentExposure(flag, variant);
  }, [flag, variant]);
}
