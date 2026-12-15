import type { Prisma } from "generated/prisma";

import type {
  ActionTargetType,
  GovernanceAction,
  GovernanceActionDataMap,
} from "~/lib/governance/activity-log";

type LogInput<A extends GovernanceAction> = {
  actorId: string | null;
  actorRole?: string | null;
  action: A;
  target: { type: ActionTargetType; id: string };
  processId?: string | null;
  /** Snapshots and excerpts only: never full bodies or emails. */
  data: GovernanceActionDataMap[A];
};

/** Writes an admin activity entry. Call inside the transaction of the change it records. */
export function logGovernanceAction<A extends GovernanceAction>(
  tx: Pick<Prisma.TransactionClient, "governanceActionLog">,
  input: LogInput<A>,
) {
  return tx.governanceActionLog.create({
    data: {
      actorId: input.actorId,
      actorRole: input.actorRole ?? null,
      action: input.action,
      targetType: input.target.type,
      targetId: input.target.id,
      processId: input.processId ?? null,
      data: input.data as Prisma.InputJsonValue,
    },
  });
}
