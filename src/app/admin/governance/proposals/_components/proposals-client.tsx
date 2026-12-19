"use client";

import { useMemo } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";

import type { ValuationRow } from "./proposal-columns";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";
import { AdvancedDataTable } from "~/components/tables/advanced-data-table";

import { proposalColumns } from "./proposal-columns";

export function ProposalsClient({
  rows,
  isAdmin,
}: {
  rows: ValuationRow[];
  isAdmin: boolean;
}) {
  const addButton = useMemo(
    () =>
      isAdmin ? (
        <Link
          href="/admin/governance/proposals/new"
          className={cn(buttonVariants(), "h-11 text-sm")}
        >
          <PlusIcon className="mr-1 h-4 w-4" aria-hidden />
          Official proposal
        </Link>
      ) : undefined,
    [isAdmin],
  );

  return (
    <div className="py-4">
      <AdvancedDataTable
        searchKey="title"
        searchPlaceholder="Search by title"
        columns={proposalColumns}
        mobileHiddenColumnIds={["process", "draft", "valuators"]}
        data={rows}
        addButton={addButton}
      />
    </div>
  );
}
