import { cache } from "react";
import Link from "next/link";
import { notFound } from "next/navigation";
import { TRPCError } from "@trpc/server";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/server";
import { buttonVariants } from "~/components/ui/button";

import { AmendmentForm } from "../../_components/amendment-form";

type Props = { params: Promise<{ id: string }> };

export const metadata = { title: "Amend proposal", robots: { index: false } };

const getContext = cache(async (amendableId: string) => {
  try {
    return await api.governance.amendment.context({ amendableId });
  } catch (error) {
    if (error instanceof TRPCError && error.code === "NOT_FOUND") return null;
    throw error;
  }
});

export default async function AmendProposalPage({ params }: Props) {
  const { id } = await params;
  const data = await getContext(id);
  if (!data) notFound();

  const { amendable, process, draft, ability } = data;
  const backHref = `/governance/proposals/${amendable.id}`;
  const signInHref = `/auth/sign-in?callbackUrl=${encodeURIComponent(
    `${backHref}/amend`,
  )}`;

  return (
    <>
      <header className="site-header">
        <div className="flex flex-col gap-4">
          <Link
            href={backHref}
            className="text-muted-foreground hover:text-foreground w-fit py-2 text-sm underline-offset-2 hover:underline"
          >
            Back to {amendable.reference ?? "the proposal"}
          </Link>
          <h1>Amend this proposal</h1>
          <p className="description">
            Suggest new wording for &ldquo;{amendable.title}&rdquo;. Edit the
            text below; your changes appear next to it as you type.
          </p>
        </div>
      </header>

      <section className="site-section">
        {ability.ok ? (
          <AmendmentForm
            amendable={amendable}
            draft={draft}
            maxChars={process.proposalBodyMaxChars}
          />
        ) : (
          <div className="max-w-2xl space-y-4">
            <p className="text-base">{ability.message}</p>
            <div className="flex flex-wrap gap-3">
              {ability.reason === "sign_in" && (
                <Link
                  href={signInHref}
                  className={cn(buttonVariants(), "h-11")}
                >
                  Sign in to amend
                </Link>
              )}
              <Link
                href={backHref}
                className={cn(buttonVariants({ variant: "outline" }), "h-11")}
              >
                Back to the proposal
              </Link>
            </div>
          </div>
        )}
      </section>
    </>
  );
}
