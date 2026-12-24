import { Inject, Injectable } from '@nestjs/common';
import type { ApiEnv } from '@hunchlabs/config';

import { API_ENV } from '../../../config/api-config.module';
import type { PrismaTx } from '../../../infrastructure/prisma/prisma.service';
import { maskedUserLabel } from '../domain/masking';

/**
 * Who is staff and how to name people in staff surfaces: staff are shown by their Workspace
 * e-mail (colleagues, not data principals); everyone else by a masked label.
 */
@Injectable()
export class StaffDirectory {
  private readonly staffDomains: readonly string[];

  constructor(@Inject(API_ENV) env: Pick<ApiEnv, 'STAFF_EMAIL_DOMAINS'>) {
    this.staffDomains = env.STAFF_EMAIL_DOMAINS.map((domain) => domain.trim().toLowerCase()).filter(Boolean);
  }

  get domains(): readonly string[] {
    return this.staffDomains;
  }

  /** With no STAFF_EMAIL_DOMAINS configured (local dev) every e-mail counts as a staff domain. */
  isStaffEmail(email: string | null | undefined): boolean {
    if (this.staffDomains.length === 0) return true;
    const domain = email?.split('@')[1]?.toLowerCase();
    return Boolean(domain && this.staffDomains.includes(domain));
  }

  async labels(db: PrismaTx, userIds: Iterable<string | null | undefined>): Promise<Map<string, string>> {
    const ids = [...new Set([...userIds].filter((id): id is string => Boolean(id)))];
    if (ids.length === 0) return new Map();
    const users = await db.user.findMany({
      where: { id: { in: ids } },
      select: { id: true, name: true, emailNormalized: true, phoneE164: true, platformRoles: { select: { id: true }, take: 1 } },
    });
    const labels = new Map<string, string>();
    for (const user of users) {
      const isStaff = user.platformRoles.length > 0;
      labels.set(user.id, isStaff && user.emailNormalized ? user.emailNormalized : maskedUserLabel(user));
    }
    for (const id of ids) if (!labels.has(id)) labels.set(id, `User ${id.slice(0, 8)}`);
    return labels;
  }
}
