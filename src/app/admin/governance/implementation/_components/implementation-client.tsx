"use client";

import type { ImplementationRow } from "./implementation-columns";
import { AdvancedDataTable } from "~/components/tables/advanced-data-table";

import { implementationColumns } from "./implementation-columns";

export function ImplementationClient({ rows }: { rows: ImplementationRow[] }) {
  return (
    <div className="py-4">
      <AdvancedDataTable
        searchKey="title"
        searchPlaceholder="Search by title"
        columns={implementationColumns}
        mobileHiddenColumnIds={["process", "updated"]}
        data={rows}
      />
    </div>
  );
}
