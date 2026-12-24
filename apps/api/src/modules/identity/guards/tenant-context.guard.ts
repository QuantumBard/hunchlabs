import { type CanActivate, type ExecutionContext, Injectable } from '@nestjs/common';
import { permissionsForRole } from '@hunchlabs/auth';
import type { OrganisationRole } from '@hunchlabs/contracts';

import { ApiException, notFound } from '../../../common/errors/api.exception';
import { PrismaService } from '../../../infrastructure/prisma/prisma.service';
import { requestOf, requireActor } from './guard-utils';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * Resolves the organisation from the `:organisationId` route param or the `X-Organisation-Id`
 * header and loads the caller's ACTIVE membership (Plan 01 §6.3). Non-members — including
 * staff, who use /v1/admin — get 404 so organisation ids cannot be probed.
 */
@Injectable()
export class TenantContextGuard implements CanActivate {
  constructor(private readonly prisma: PrismaService) {}

  async canActivate(context: ExecutionContext): Promise<boolean> {
    const request = requestOf(context);
    if (request.tenant) return true;
    const actor = requireActor(context);

    const fromParam = typeof request.params?.organisationId === 'string' ? request.params.organisationId : undefined;
    const fromHeader = request.header('x-organisation-id')?.trim() || undefined;
    if (fromParam && fromHeader && fromParam.toLowerCase() !== fromHeader.toLowerCase()) {
      throw new ApiException(400, 'VALIDATION_ERROR', 'X-Organisation-Id does not match the organisation in the URL.');
    }
    const organisationId = (fromParam ?? fromHeader)?.toLowerCase();
    if (!organisationId) {
      throw new ApiException(400, 'VALIDATION_ERROR', 'Missing X-Organisation-Id header.');
    }
    if (!UUID.test(organisationId)) throw notFound('Organisation not found.');

    const membership = await this.prisma.membership.findUnique({
      where: { organisationId_userId: { organisationId, userId: actor.userId } },
      select: { id: true, role: true, status: true, organisation: { select: { status: true } } },
    });
    if (!membership || membership.status !== 'ACTIVE' || membership.organisation.status === 'OFFBOARDED') {
      throw notFound('Organisation not found.');
    }

    const role = membership.role as OrganisationRole;
    request.tenant = {
      organisationId,
      membershipId: membership.id,
      userId: actor.userId,
      role,
      permissions: permissionsForRole(role),
    };
    return true;
  }
}
