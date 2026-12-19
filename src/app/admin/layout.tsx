import type { Metadata } from "next";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";

import { env } from "~/env";
import { getSession } from "~/server/better-auth/server";
import { HydrateClient } from "~/trpc/server";
import { SidebarInset, SidebarProvider } from "~/components/ui/sidebar";

import { AppSidebar } from "./_components/app-sidebar";

// The admin panel is private.
export const metadata: Metadata = {
  robots: { index: false, follow: false },
};

type Props = {
  children: React.ReactNode;
};

export default async function AdminPanelLayout(props: Props) {
  const session = await getSession();

  if (!session) {
    redirect(
      `/auth/sign-in?callbackUrl=${encodeURIComponent(
        `${env.BETTER_AUTH_URL}/admin`,
      )}`,
    );
  }

  const role = session?.user?.role;
  if (role !== "ADMIN" && role !== "ARTISAN" && role !== "MANAGER") {
    redirect(`/unauthorized`);
  }

  // The sidebar saves its open state in this cookie when it is toggled.
  const sidebarOpen = (await cookies()).get("sidebar_state")?.value !== "false";

  return (
    <HydrateClient>
      <SidebarProvider
        defaultOpen={sidebarOpen}
        style={
          {
            "--sidebar-width": "calc(var(--spacing) * 72)",
            "--header-height": "calc(var(--spacing) * 12)",
          } as React.CSSProperties
        }
      >
        <AppSidebar variant="inset" session={session} />
        {/* clip, not hidden: hidden makes this a scroll container, which
            stops the sticky form toolbars from sticking. */}
        <SidebarInset className="min-w-0 overflow-x-clip">
          <div className="min-w-0 flex-1">{props.children}</div>
        </SidebarInset>
      </SidebarProvider>
    </HydrateClient>
  );
}
