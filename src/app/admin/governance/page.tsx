import Link from "next/link";

import { phaseLabel } from "~/lib/governance/phase-rules";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";
import { buttonVariants } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";

import { TrailHeader } from "../_components/trail-header";
import { requireStaff } from "../_lib/require-staff";

export const metadata = {
  title: "Governance",
};

export default async function AdminGovernancePage() {
  const session = await requireStaff();
  const isAdmin = session.user.role === "ADMIN";
  const processes = await api.governance.process.adminList();

  return (
    <>
      <TrailHeader breadcrumbs={[{ label: "Governance" }]} />
      <div className="admin-container space-y-6">
        <div className="admin-header">
          <div>
            <h1>Governance</h1>
            <p>
              Processes, proposals and meetings where members make decisions
              together.
            </p>
          </div>
          {isAdmin && (
            <Link
              href="/admin/governance/processes/new"
              className={cn(buttonVariants(), "h-11")}
            >
              New process
            </Link>
          )}
        </div>

        {processes.length === 0 ? (
          <Empty className="border">
            <EmptyHeader>
              <EmptyTitle>No processes yet</EmptyTitle>
              <EmptyDescription>
                {isAdmin
                  ? "Create a process to start collecting proposals."
                  : "An admin needs to create a process before proposals can be collected."}
              </EmptyDescription>
            </EmptyHeader>
          </Empty>
        ) : (
          <ul className="divide-y rounded-md border">
            {processes.map((process) => (
              <li
                key={process.id}
                className="flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between"
              >
                <div className="min-w-0">
                  <p className="font-medium">{process.title}</p>
                  <p className="text-muted-foreground text-sm">
                    {phaseLabel(process.phase)} · {process._count.proposals}{" "}
                    published{" "}
                    {process._count.proposals === 1 ? "proposal" : "proposals"}
                  </p>
                </div>
                <div className="flex gap-2">
                  <Link
                    href={`/governance/processes/${process.slug}`}
                    className={cn(buttonVariants({ variant: "ghost" }), "h-11")}
                  >
                    {process.phase === "DRAFT" ? "Preview" : "View public page"}
                  </Link>
                  {isAdmin && (
                    <Link
                      href={`/admin/governance/processes/${process.id}`}
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "h-11",
                      )}
                    >
                      Edit
                    </Link>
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
