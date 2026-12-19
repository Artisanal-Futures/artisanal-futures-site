import Link from "next/link";
import { redirect } from "next/navigation";

import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { getSession } from "~/server/better-auth/server";
import { api } from "~/trpc/server";

import { NotificationList } from "./_components/notification-list";
import { NotificationSettingsForm } from "./_components/notification-settings-form";

const PATH = "/governance/notifications";

export async function generateMetadata() {
  return buildPageMetadata({
    title: "Notifications",
    description: "Your governance notifications and email settings.",
    path: PATH,
    noIndex: true,
  });
}

export default async function NotificationsPage() {
  const session = await getSession();
  if (!session?.user) {
    redirect(`/auth/sign-in?callbackUrl=${encodeURIComponent(PATH)}`);
  }

  const settings = await api.governance.notification.getSettings();

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href="/governance"
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            Governance
          </Link>
          <h1>Notifications</h1>
          <p className="description">
            Updates on the proposals, meetings and processes you follow, and on
            your own contributions.
          </p>
        </div>
      </header>

      <section className="site-section grid gap-10 lg:grid-cols-[minmax(0,1fr)_20rem]">
        <NotificationList />
        <aside aria-labelledby="email-settings-heading" className="space-y-4">
          <h2 id="email-settings-heading" className="text-lg font-semibold">
            Email
          </h2>
          <NotificationSettingsForm initial={settings} />
        </aside>
      </section>
    </>
  );
}
