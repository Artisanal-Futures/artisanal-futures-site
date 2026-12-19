import Link from "next/link";

import { REPORT_REASONS } from "~/lib/governance/constants";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import { REPORT_REASON_LABELS } from "~/lib/governance/moderation";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";

import { TrailHeader } from "../../_components/trail-header";
import { requireStaff } from "../../_lib/require-staff";
import { BlockAuthorButton } from "./_components/block-author-button";
import { ModerationActions } from "./_components/moderation-actions";

export const metadata = { title: "Moderation" };

type Props = {
  searchParams: Promise<{ status?: string }>;
};

export default async function AdminModerationPage({ searchParams }: Props) {
  await requireStaff();
  const { status: statusParam } = await searchParams;
  const status = statusParam === "hidden" ? "hidden" : "pending";
  const [items, pendingCount] = await Promise.all([
    api.governance.moderation.queue({ status }),
    api.governance.moderation.pendingCount(),
  ]);

  const tabClass = (active: boolean) =>
    cn(
      "inline-flex h-11 items-center border-b-2 px-3 text-sm font-medium",
      active
        ? "border-primary text-foreground"
        : "text-muted-foreground hover:text-foreground border-transparent",
    );

  return (
    <>
      <TrailHeader
        breadcrumbs={[
          { label: "Governance", href: "/admin/governance" },
          { label: "Moderation" },
        ]}
      />
      <div className="admin-container">
        <div className="admin-header">
          <div>
            <h1>Moderation</h1>
            <p>
              Review reported proposals, comments and meetings. Anything
              reported by three people is hidden until someone here decides.
            </p>
          </div>
        </div>

        <nav aria-label="Moderation views" className="flex gap-2 border-b">
          <Link
            href="/admin/governance/moderation"
            className={tabClass(status === "pending")}
            aria-current={status === "pending" ? "page" : undefined}
          >
            Waiting for review{pendingCount > 0 ? ` (${pendingCount})` : ""}
          </Link>
          <Link
            href="/admin/governance/moderation?status=hidden"
            className={tabClass(status === "hidden")}
            aria-current={status === "hidden" ? "page" : undefined}
          >
            Hidden
          </Link>
        </nav>

        {items.length === 0 ? (
          <p className="text-muted-foreground py-10">
            {status === "pending"
              ? "Nothing is waiting for review."
              : "Nothing is hidden right now."}
          </p>
        ) : (
          <ul className="divide-y border-b">
            {items.map((item) => (
              <li key={item.id} className="space-y-3 py-6">
                <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
                  <span className="text-muted-foreground text-sm">
                    {item.context}
                  </span>
                  {item.author && (
                    <span className="text-muted-foreground text-sm">
                      by {item.author}
                    </span>
                  )}
                </div>
                <h2 className="text-lg font-semibold">{item.title}</h2>
                {item.excerpt && (
                  <p className="max-w-3xl break-words">{item.excerpt}</p>
                )}

                <dl className="grid max-w-3xl gap-x-6 gap-y-1 text-sm sm:grid-cols-[auto_1fr]">
                  <dt className="font-medium">Reports</dt>
                  <dd>
                    {item.reportsCount}:{" "}
                    {REPORT_REASONS.filter((r) => item.reasons[r] > 0)
                      .map(
                        (r) =>
                          `${REPORT_REASON_LABELS[r].label} (${item.reasons[r]})`,
                      )
                      .join(", ")}
                  </dd>
                  <dt className="font-medium">Last report</dt>
                  <dd>{formatGovernanceDateTime(item.lastReportedAt)}</dd>
                  {item.hiddenAt && (
                    <>
                      <dt className="font-medium">Hidden</dt>
                      <dd>
                        {formatGovernanceDateTime(item.hiddenAt)}
                        {item.autoHidden
                          ? ", automatically after reports"
                          : ", by a moderator"}
                      </dd>
                    </>
                  )}
                </dl>

                {item.details.length > 0 && (
                  <div className="max-w-3xl space-y-2">
                    <h3 className="text-sm font-medium">What reporters said</h3>
                    <ul className="space-y-2">
                      {item.details.map((detail, index) => (
                        <li
                          key={index}
                          className="border-l-2 pl-3 text-sm break-words"
                        >
                          {detail.text}
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                <div className="flex flex-wrap items-center gap-2">
                  <Link
                    href={item.publicUrl}
                    className="text-primary inline-flex h-11 items-center px-1 text-sm underline underline-offset-2"
                  >
                    View on site
                  </Link>
                  {item.adminUrl && (
                    <Link
                      href={item.adminUrl}
                      className="text-primary inline-flex h-11 items-center px-1 text-sm underline underline-offset-2"
                    >
                      Open in admin
                    </Link>
                  )}
                  <ModerationActions
                    moderationId={item.id}
                    status={item.status}
                    kind={item.kind}
                  />
                  {item.authorBlockable &&
                    !item.authorBlocked &&
                    item.authorId && (
                      <BlockAuthorButton
                        authorId={item.authorId}
                        authorName={item.author ?? "this author"}
                      />
                    )}
                  {item.authorBlocked && (
                    <span className="text-muted-foreground text-sm">
                      Author is blocked
                    </span>
                  )}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </>
  );
}
