import { redirect } from "next/navigation";

import { getSession } from "~/server/better-auth/server";

export default async function AdminPage() {
  const session = await getSession();
  if (session?.user?.role === "MANAGER") redirect("/admin/governance");
  redirect("/admin/dashboard");
}
