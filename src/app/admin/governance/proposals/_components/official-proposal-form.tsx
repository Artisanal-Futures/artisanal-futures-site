"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import { phaseLabel } from "~/lib/governance/phase-rules";
import type { GovernancePhase } from "~/lib/governance/constants";
import { api } from "~/trpc/react";
import { Label } from "~/components/ui/label";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";
import { ProposalForm } from "~/app/(site)/governance/proposals/_components/proposal-form";

type ProcessOption = {
  id: string;
  title: string;
  phase: GovernancePhase;
  proposalBodyMaxChars: number;
};

export function OfficialProposalForm({
  processes,
  initialProcessId,
  meeting,
}: {
  processes: ProcessOption[];
  initialProcessId: string | null;
  meeting: { id: string; title: string } | null;
}) {
  const router = useRouter();
  const [processId, setProcessId] = useState(
    initialProcessId ?? processes[0]?.id ?? "",
  );
  const process = processes.find((p) => p.id === processId);
  const categories = api.governance.category.list.useQuery(
    { processId },
    { enabled: !!processId },
  );

  const create = api.governance.valuation.createOfficial.useMutation({
    onSuccess: ({ id, message }) => {
      toast.success(message);
      router.push(`/admin/governance/proposals/${id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  if (processes.length === 0) {
    return (
      <p className="text-muted-foreground">
        No process is accepting official proposals right now. Official
        proposals can be added while a process is collecting, supporting or
        evaluating proposals.
      </p>
    );
  }

  return (
    <div className="space-y-6">
      <div className="space-y-2">
        <Label htmlFor="official-process" className="text-base">
          Process
        </Label>
        <NativeSelect
          id="official-process"
          value={processId}
          onChange={(e) => setProcessId(e.target.value)}
          className="h-11 min-w-72"
        >
          {processes.map((p) => (
            <NativeSelectOption key={p.id} value={p.id}>
              {p.title} ({phaseLabel(p.phase)})
            </NativeSelectOption>
          ))}
        </NativeSelect>
      </div>
      {meeting && (
        <p className="text-sm">
          This proposal will be marked as coming from the meeting{" "}
          <span className="font-medium">{meeting.title}</span>.
        </p>
      )}
      {process && (
        <ProposalForm
          key={process.id}
          categories={(categories.data ?? []).map((c) => ({
            id: c.id,
            name: c.name,
          }))}
          maxChars={process.proposalBodyMaxChars}
          submitLabel="Publish official proposal"
          pending={create.isPending || create.isSuccess}
          onSubmit={(values) =>
            create.mutate({
              ...values,
              processId: process.id,
              meetingId: meeting?.id ?? null,
            })
          }
        />
      )}
    </div>
  );
}
