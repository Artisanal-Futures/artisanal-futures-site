import { requireAdmin } from "../_lib/require-admin";

export default async function AdminMapConnectionsLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  await requireAdmin();
  return <>{children}</>;
}
