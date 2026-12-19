import type { Prisma, PrismaClient } from "generated/prisma";

import type { Viewer } from "~/lib/governance/abilities";
import type { GovernanceRole } from "~/lib/governance/constants";

/** The client or an interactive-transaction client. */
export type GovernanceDb = PrismaClient | Prisma.TransactionClient;

type SessionLike =
  | { user?: { id: string; role?: string | null } | null }
  | null
  | undefined;

export function toViewer(session: SessionLike): Viewer {
  const user = session?.user;
  if (!user?.id || !user.role) return null;
  return { id: user.id, role: user.role as GovernanceRole };
}
