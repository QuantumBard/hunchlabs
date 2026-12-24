import type { InviteCodeDto } from '@hunchlabs/contracts';
import type { BadgeTone } from '@hunchlabs/ui';

/** Display state of a code: disabled beats expired beats used up. */
export function inviteCodeState(code: Pick<InviteCodeDto, 'disabledAt' | 'expiresAt' | 'uses' | 'maxUses'>, now: Date): { tone: BadgeTone; text: string } {
  if (code.disabledAt) return { tone: 'error', text: 'Disabled' };
  if (code.expiresAt && new Date(code.expiresAt).getTime() <= now.getTime()) return { tone: 'neutral', text: 'Expired' };
  if (code.uses >= code.maxUses) return { tone: 'neutral', text: 'Used up' };
  return { tone: 'success', text: 'Active' };
}
