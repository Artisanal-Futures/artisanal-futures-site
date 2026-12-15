import Link from "next/link";
import { Plus } from "lucide-react";

import { parseProposalFilters, serializeFilters } from "~/lib/governance/filters";
import { phaseDescription, phaseLabel } from "~/lib/governance/phase-rules";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";
import { buttonVariants } from "~/components/ui/button";
import {
  Empty,
  EmptyDescription,
  EmptyHeader,
  EmptyTitle,
} from "~/components/ui/empty";

import { ProposalFilters, SortSelect } from "./_components/proposal-filters";
import { PaginationLinks, ProposalList } from "./_components/proposal-list";

type Props = {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
};

export async function generateMetadata() {
  return buildPageMetadata({
    title: "Proposals",
    description:
      "Read, support and discuss proposals from Artisanal Futures members.",
    path: "/governance/proposals",
  });
}

export default async function ProposalsPage({ searchParams }: Props) {
  const filters = parseProposalFilters(await searchParams);
  const data = await api.governance.proposal.list(filters);

  if (data.mode === "picker") {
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
            <h1>Proposals</h1>
            {data.processes.length > 0 && (
              <p className="description">
                Choose a process to see its proposals.
              </p>
            )}
          </div>
        </header>
        <section className="site-section">
          {data.processes.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>No open processes yet</EmptyTitle>
                <EmptyDescription>
                  Proposals open when a process starts collecting them.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ul className="divide-border divide-y rounded-lg border">
              {data.processes.map((p) => (
                <li key={p.id}>
                  <Link
                    href={`/governance/proposals?process=${p.slug}`}
                    className="hover:bg-accent flex flex-col gap-1 p-5"
                  >
                    <span className="text-lg font-semibold">{p.title}</span>
                    <span className="text-muted-foreground text-sm">
                      {phaseLabel(p.phase)}, {p._count.proposals}{" "}
                      {p._count.proposals === 1 ? "proposal" : "proposals"}
                    </span>
                  </Link>
                </li>
              ))}
            </ul>
          )}
        </section>
      </>
    );
  }

  const current = {
    ...filters,
    process: data.single ? undefined : data.process.slug,
    order: data.sort,
    seed: data.seed,
  };
  const hrefFor = (page: number) => {
    const query = serializeFilters({ ...current, page });
    return query ? `/governance/proposals?${query}` : "/governance/proposals";
  };
  const newHref = `/governance/proposals/new${
    data.single ? "" : `?process=${data.process.slug}`
  }`;
  const signInHref = `/auth/sign-in?callbackUrl=${encodeURIComponent(newHref)}`;

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={
              data.single
                ? "/governance"
                : `/governance/processes/${data.process.slug}`
            }
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            {data.single ? "Governance" : data.process.title}
          </Link>
          <h1>Proposals</h1>
          <p className="description">
            {data.single && <>{data.process.title}. </>}
            {phaseLabel(data.process.phase)}:{" "}
            {phaseDescription(data.process.phase)}
          </p>
          <div className="flex flex-wrap items-center gap-3">
            {data.createAbility.ok ? (
              <Link href={newHref} className={cn(buttonVariants(), "h-11")}>
                <Plus className="mr-1 size-4" aria-hidden />
                New proposal
              </Link>
            ) : data.createAbility.reason === "sign_in" &&
              data.rules.createProposals ? (
              <Link
                href={signInHref}
                className={cn(buttonVariants({ variant: "outline" }), "h-11")}
              >
                Sign in to create a proposal
              </Link>
            ) : data.createAbility.reason !== "phase" &&
              data.createAbility.reason !== "sign_in" ? (
              <p className="text-muted-foreground text-sm">
                {data.createAbility.message}
              </p>
            ) : null}
            {data.rules.supports &&
              data.viewer.remainingSupports !== null &&
              data.process.supportLimitPerUser !== null && (
                <p className="text-sm font-medium">
                  You have {data.viewer.remainingSupports} of{" "}
                  {data.process.supportLimitPerUser} supports left.
                </p>
              )}
          </div>
        </div>
      </header>

      <section className="site-section grid gap-8 lg:grid-cols-[18rem_1fr]">
        <aside aria-label="Filter proposals">
          <ProposalFilters
            filters={current}
            categories={data.categories}
            signedIn={data.viewer.signedIn}
            showTypeFilter={data.process.amendmentsEnabled || !!filters.type}
          />
        </aside>

        <div className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-muted-foreground text-sm" aria-live="polite">
              {data.total} {data.total === 1 ? "proposal" : "proposals"}
              {filters.withdrawn ? " withdrawn" : ""}
            </p>
            <SortSelect filters={current} sort={data.sort} sorts={data.sorts} />
          </div>

          {data.items.length === 0 ? (
            <Empty className="border">
              <EmptyHeader>
                <EmptyTitle>No proposals match</EmptyTitle>
                <EmptyDescription>
                  Try other filters, or check back once members add proposals.
                </EmptyDescription>
              </EmptyHeader>
            </Empty>
          ) : (
            <ProposalList items={data.items} />
          )}

          <PaginationLinks
            page={data.page}
            pageCount={data.pageCount}
            hrefFor={hrefFor}
          />
        </div>
      </section>
    </>
  );
}
