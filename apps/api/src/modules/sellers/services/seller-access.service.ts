import { Injectable } from '@nestjs/common';
import type { AuthenticatedActor } from '@hunchlabs/auth';

import { PrismaService } from '../../../infrastructure/prisma/prisma.service';

/** Registry default of `seller_invite_only` (packages/feature-flags): invite-only during the pilot. */
export const SELLER_INVITE_ONLY_DEFAULT = true;
const FLAG_KEY = 'seller_invite_only';
const CACHE_TTL_MS = 30_000;

interface FlagState {
  inviteOnly: boolean;
  allowUserIds: string[];
}

/** Reads an override value written as `true`, `"true"`, `{ "enabled": true }` or `{ "value": true }`. */
export function parseBooleanFlagValue(value: unknown, fallback: boolean): boolean {
  if (typeof value === 'boolean') return value;
  if (value === 'true' || value === 'false') return value === 'true';
  if (value && typeof value === 'object') {
    const record = value as Record<string, unknown>;
    if (typeof record.enabled === 'boolean') return record.enabled;
    if (typeof record.value === 'boolean') return record.value;
  }
  return fallback;
}

/**
 * Plan 01 X-9: while `seller_invite_only` is on, creating an organisation needs
 * `actor.sellerAccessGranted` (set when a seller invite code is redeemed) or a user allow-list
 * entry on the flag override. The API has no FlagService dependency yet, so the override row in
 * `feature_flag_overrides` is read directly (cached 30 s, same TTL as the registry's FlagService).
 */
@Injectable()
export class SellerAccessService {
  private cached: { state: FlagState; at: number } | null = null;

  constructor(private readonly prisma: PrismaService) {}

  async canCreateOrganisation(actor: Pick<AuthenticatedActor, 'userId' | 'sellerAccessGranted'>): Promise<boolean> {
    if (actor.sellerAccessGranted) return true;
    const state = await this.state();
    if (!state.inviteOnly) return true;
    return state.allowUserIds.includes(actor.userId);
  }

  /** Drops the cache (tests and admin flag changes). */
  invalidate(): void {
    this.cached = null;
  }

  private async state(): Promise<FlagState> {
    if (this.cached && Date.now() - this.cached.at < CACHE_TTL_MS) return this.cached.state;
    const row = await this.prisma.featureFlagOverride.findUnique({ where: { key: FLAG_KEY } });
    const allow = Array.isArray(row?.allowUserIds) ? (row.allowUserIds as unknown[]).filter((id): id is string => typeof id === 'string') : [];
    const state: FlagState = {
      inviteOnly: row ? parseBooleanFlagValue(row.value, SELLER_INVITE_ONLY_DEFAULT) : SELLER_INVITE_ONLY_DEFAULT,
      allowUserIds: allow,
    };
    this.cached = { state, at: Date.now() };
    return state;
  }
}
