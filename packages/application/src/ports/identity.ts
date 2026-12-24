/**
 * Identity ports consumed by other modules (Plan 01 §15.1). Implementations live in the API's
 * IdentityModule; commerce code depends only on these interfaces.
 */

/** Auth facts from Supabase (`identity_private.auth_user_snapshot`) or, in dev, from the JWT. */
export interface AuthUserSnapshot {
  id: string;
  email: string | null;
  phone: string | null;
  emailConfirmedAt: Date | null;
  phoneConfirmedAt: Date | null;
  identities: ReadonlyArray<{ provider: string; createdAt: Date | null; lastSignInAt: Date | null }>;
  hasVerifiedTotp: boolean;
}

export interface AuthSnapshotReaderPort {
  getUser(userId: string): Promise<AuthUserSnapshot | null>;
}

export interface SessionState {
  exists: boolean;
  notAfter: Date | null;
}

/** Session liveness (`identity_private.session_state`); revoked sessions fail within the cache TTL. */
export interface SessionStatePort {
  getSession(sessionId: string): Promise<SessionState>;
}

/**
 * Risk inputs for the commerce risk engine (Plan 02 §8.2, Plan 01 §15.1 A1-11). All hashes are
 * salted with PII_HASH_SECRET; no raw contact data crosses this port.
 */
export interface UserRiskProfile {
  userId: string;
  accountCreatedAt: Date;
  accountAgeDays: number;
  signupMethod: string | null;
  phoneVerifiedAt: Date | null;
  emailVerifiedAt: Date | null;
  phoneHash: string | null;
  emailDomain: string | null;
  nameHash: string | null;
  otpSmsSendsLast24h: number;
  distinctSessionIpHashes30d: readonly string[];
  deviceIdHashes: readonly string[];
  mfaEnrolled: boolean;
  identitiesCount: number;
  phoneChangedLast30d: boolean;
}

export interface UserRiskProfileReader {
  get(userId: string): Promise<UserRiskProfile | null>;
  /** Active or invited member of the organisation (SELLER_MEMBER_PURCHASE). */
  isOrgMember(userId: string, organisationId: string): Promise<boolean>;
}

/** Why an erasure request cannot complete yet (open pre-orders, unpaid seller obligations…). */
export interface ErasureBlocker {
  code: string;
  message: string;
  /** When the blocker is expected to clear (retention end, dispatch), if known. */
  until?: Date;
}

/** Registered by other modules; the DPR erasure flow asks every port before erasing. */
export interface ErasureBlockerPort {
  readonly name: string;
  blockersFor(userId: string): Promise<readonly ErasureBlocker[]>;
}

/** Commerce's retention check (Plan 01 §8.3): keep buyer data while pre-orders are open or in a statutory window. */
export interface PreorderRetentionPort {
  canErase(userId: string): Promise<{ allowed: boolean; blockers: readonly ErasureBlocker[] }>;
}

/** Framework-free registry; the API provides one singleton. */
export class ErasureBlockerRegistry {
  private readonly ports = new Map<string, ErasureBlockerPort>();

  register(port: ErasureBlockerPort): void {
    if (this.ports.has(port.name)) {
      throw new Error(`Erasure blocker port "${port.name}" is already registered`);
    }
    this.ports.set(port.name, port);
  }

  registerPreorderRetention(name: string, port: PreorderRetentionPort): void {
    this.register({
      name,
      blockersFor: async (userId) => {
        const result = await port.canErase(userId);
        return result.allowed ? [] : result.blockers;
      },
    });
  }

  names(): string[] {
    return [...this.ports.keys()];
  }

  async blockersFor(userId: string): Promise<Array<ErasureBlocker & { source: string }>> {
    const results = await Promise.all(
      [...this.ports.values()].map(async (port) =>
        (await port.blockersFor(userId)).map((blocker) => ({ ...blocker, source: port.name })),
      ),
    );
    return results.flat();
  }
}
