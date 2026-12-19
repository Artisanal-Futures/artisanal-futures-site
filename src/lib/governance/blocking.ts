/**
 * Governance-only user blocking. A blocked user can still sign in and read,
 * but cannot take part (see `participant` in ./abilities). Staff decide.
 *
 * Pure: callers load the data and pass plain values in.
 */
import type { Ability, DenyReason } from "./abilities";
import type { GovernanceRole } from "./constants";
import { isGovernanceStaff } from "./roles";

export const BLOCKED_PARTICIPATION_MESSAGE =
  "Your participation in governance is paused. Contact the cooperative if you think this is a mistake.";

type RoleLike = string | null | undefined;

export type BlockViewer = { id: string; role: RoleLike } | null;
export type BlockTarget = { id: string; role: RoleLike; blocked: boolean };

const OK: Ability = { ok: true };
const deny = (reason: DenyReason): Ability => ({ ok: false, reason });

const staff = (role: RoleLike) => isGovernanceStaff(role as GovernanceRole);

/** ADMIN and MANAGER may block a participant who is not staff and not themselves. */
export function canBlockUser(
  viewer: BlockViewer,
  target: BlockTarget,
): Ability {
  if (!viewer) return deny("sign_in");
  if (!staff(viewer.role)) return deny("not_staff");
  if (viewer.id === target.id) return deny("block_self");
  if (staff(target.role)) return deny("block_staff");
  if (target.blocked) return deny("already_blocked");
  return OK;
}

export function canUnblockUser(
  viewer: BlockViewer,
  target: BlockTarget,
): Ability {
  if (!viewer) return deny("sign_in");
  if (!staff(viewer.role)) return deny("not_staff");
  if (!target.blocked) return deny("not_blocked");
  return OK;
}

/**
 * Whether content is hidden from public view. This is the single rule that
 * keeps moderation and blocking from undoing each other: blocking a user
 * never clears a moderation hide, and unblocking only reveals content that
 * moderation has not hidden separately. Always derive visibility from this,
 * never by writing one flag over the other.
 */
export function shouldBeHidden({
  moderationHidden,
  authorBlocked,
}: {
  moderationHidden: boolean;
  authorBlocked: boolean;
}): boolean {
  return moderationHidden || authorBlocked;
}
