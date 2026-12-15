"use client";

import { useMemo } from "react";
import Link from "next/link";
import { PlusIcon } from "lucide-react";

import type { RouterOutputs } from "~/trpc/react";
import { cn } from "~/lib/utils";
import { buttonVariants } from "~/components/ui/button";
import { AdvancedDataTable } from "~/components/tables/advanced-data-table";

import { processColumns } from "./process-columns";

export function ProcessClient({
  processes,
}: {
  processes: RouterOutputs["governance"]["process"]["adminList"];
}) {
  const addButton = useMemo(
    () => (
      <Link
        href="/admin/governance/processes/new"
        className={cn(buttonVariants({ variant: "default" }), "h-11 text-sm")}
      >
        <PlusIcon className="mr-1 h-4 w-4" aria-hidden />
        New process
      </Link>
    ),
    [],
  );

  return (
    <div className="py-4">
      <AdvancedDataTable
        searchKey="title"
        searchPlaceholder="Search by title"
        columns={processColumns}
        mobileHiddenColumnIds={["proposals"]}
        data={processes}
        addButton={addButton}
      />
    </div>
  );
}
