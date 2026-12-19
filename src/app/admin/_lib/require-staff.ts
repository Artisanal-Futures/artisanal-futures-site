import { redirect } from "next/navigation";

import type { GovernanceRole } from "~/lib/governance/constants";
import { isGovernanceStaff } from "~/lib/governance/roles";
import { getSession } from "~/server/better-auth/server";

/**
 * Redirects to /unauthorized unless the current session is governance staff
 * (ADMIN or MANAGER). Returns the session.
 */
export async function requireStaff() {
  const session = await getSession();

  if (!session || !isGovernanceStaff(session.user.role as GovernanceRole)) {
    redirect("/unauthorized");
  }

  return session;
}
