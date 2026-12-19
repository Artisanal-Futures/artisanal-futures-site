import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";

import type { TiptapJSON } from "~/components/tiptap-renderer";
import {
  getEffectiveRules,
  phaseDescription,
  phaseLabel,
} from "~/lib/governance/phase-rules";
import { buildPageMetadata } from "~/lib/seo/page-metadata";
import { cn } from "~/lib/utils";
import { getSession } from "~/server/better-auth/server";
import { toViewer } from "~/server/governance/types";
import { api } from "~/trpc/server";
import { buttonVariants } from "~/components/ui/button";
import { TiptapRenderer } from "~/components/tiptap-renderer";

import { FollowButton } from "../../_components/follow-button";
import { PhaseStepper } from "../../_components/phase-stepper";

type Props = {
  params: Promise<{ slug: string }>;
};

const getProcess = cache(async (slug: string) => {
  try {
    return await api.governance.process.getBySlug({ slug });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
});

export async function generateMetadata({ params }: Props) {
  const { slug } = await params;
  const data = await getProcess(slug);
  return buildPageMetadata({
    title: data?.process.title ?? "Process not found",
    description: data?.process.subtitle ?? undefined,
    path: `/governance/processes/${slug}`,
  });
}

export default async function GovernanceProcessPage({ params }: Props) {
  const { slug } = await params;
  const data = await getProcess(slug);
  if (!data) notFound();

  const { process, categories, publishedCount } = data;
  const viewer = toViewer(await getSession());
  const followStatus = viewer
    ? await api.governance.follow.status({ processId: process.id })
    : null;
  const following = followStatus?.following ?? false;
  const returnTo = `/governance/processes/${process.slug}`;
  const description = process.description as TiptapJSON | null;
  const hasDescription =
    !!description &&
    Array.isArray(description.content) &&
    description.content.length > 0;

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
          <h1>{process.title}</h1>
          {process.subtitle && (
            <p className="description">{process.subtitle}</p>
          )}
          {process.phase === "DRAFT" && (
            <p className="w-fit rounded-md border border-amber-600 px-3 py-2 text-sm text-amber-900 dark:text-amber-200">
              Draft: only staff can see this process.
            </p>
          )}
        </div>
      </header>

      <section className="site-section space-y-4">
        <div className="space-y-1">
          <h2 className="text-2xl font-semibold">
            Now: {phaseLabel(process.phase)}
          </h2>
          <p className="text-foreground/80">
            {phaseDescription(process.phase)}
          </p>
        </div>
        <PhaseStepper phase={process.phase} dates={process} />
        <div className="flex flex-wrap items-start gap-3 pt-2">
          <Link
            href={`/governance/proposals?process=${process.slug}`}
            className={cn(buttonVariants(), "h-11")}
          >
            Browse {publishedCount}{" "}
            {publishedCount === 1 ? "proposal" : "proposals"}
          </Link>
          {getEffectiveRules(process).answersVisible && (
            <Link
              href={`/governance/processes/${process.slug}/results`}
              className={cn(buttonVariants({ variant: "outline" }), "h-11")}
            >
              See results
            </Link>
          )}
          {process.phase !== "DRAFT" && (
            <FollowButton
              target={{ processId: process.id }}
              initialFollowing={following}
              signedIn={!!viewer}
              ability={followStatus?.ability ?? { ok: true, message: null }}
              signInHref={`/auth/sign-in?callbackUrl=${encodeURIComponent(returnTo)}`}
            />
          )}
        </div>
      </section>

      {hasDescription && (
        <section className="site-section">
          <h2 className="mb-4 text-2xl font-semibold">About this process</h2>
          <TiptapRenderer
            content={description}
            className="prose dark:prose-invert max-w-3xl"
          />
        </section>
      )}

      {categories.length > 0 && (
        <section className="site-section">
          <h2 className="mb-4 text-2xl font-semibold">Categories</h2>
          <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {categories.map((category) => (
              <li key={category.id} className="rounded-lg border p-4">
                <p className="font-medium">{category.name}</p>
                {category.description && (
                  <p className="text-muted-foreground text-sm">
                    {category.description}
                  </p>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}
