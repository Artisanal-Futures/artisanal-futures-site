"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";

import type { RouterOutputs } from "~/trpc/react";
import { formatGovernanceDateTime } from "~/lib/governance/dates";
import {
  centsToDollars,
  dollarsToCents,
  proposalStateLabel,
} from "~/lib/governance/display-state";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";
import { Textarea } from "~/components/ui/textarea";

type Data = NonNullable<RouterOutputs["governance"]["valuation"]["get"]>;

function useRefreshing() {
  const router = useRouter();
  return {
    onSuccess: ({ message }: { message: string }) => {
      toast.success(message);
      router.refresh();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
}

const displayName = (u: { name: string | null; username: string | null }) =>
  u.name ?? u.username ?? "Staff member";

export function ValuatorsPanel({ data }: { data: Data }) {
  const handlers = useRefreshing();
  const assign = api.governance.valuation.assignValuator.useMutation(handlers);
  const unassign =
    api.governance.valuation.unassignValuator.useMutation(handlers);
  const assignedIds = new Set(data.valuators.map((v) => v.id));
  const available = data.staff.filter((s) => !assignedIds.has(s.id));
  const [selected, setSelected] = useState("");
  const canEdit = data.abilities.valuate.ok;

  return (
    <Card>
      <CardHeader>
        <CardTitle>Evaluators</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        {data.valuators.length === 0 ? (
          <p className="text-muted-foreground text-sm">No one assigned yet.</p>
        ) : (
          <ul className="space-y-2">
            {data.valuators.map((v) => (
              <li key={v.id} className="flex items-center justify-between gap-3">
                <span>{displayName(v)}</span>
                {canEdit && (
                  <Button
                    type="button"
                    variant="ghost"
                    className="h-11"
                    disabled={unassign.isPending}
                    onClick={() =>
                      unassign.mutate({
                        proposalId: data.proposal.id,
                        userId: v.id,
                      })
                    }
                  >
                    Remove
                    <span className="sr-only"> {displayName(v)}</span>
                  </Button>
                )}
              </li>
            ))}
          </ul>
        )}

        {canEdit && available.length > 0 && (
          <form
            className="flex flex-wrap items-end gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (!selected) return;
              assign.mutate(
                { proposalId: data.proposal.id, userId: selected },
                { onSuccess: () => setSelected("") },
              );
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="valuator">Assign an evaluator</Label>
              <NativeSelect
                id="valuator"
                value={selected}
                onChange={(e) => setSelected(e.target.value)}
                className="h-11 min-w-56"
              >
                <NativeSelectOption value="">Choose a person</NativeSelectOption>
                {available.map((s) => (
                  <NativeSelectOption key={s.id} value={s.id}>
                    {displayName(s)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>
            <Button
              type="submit"
              variant="outline"
              className="h-11"
              disabled={!selected || assign.isPending}
            >
              Assign
            </Button>
          </form>
        )}
        {!canEdit && (
          <p className="text-muted-foreground text-sm">
            {data.abilities.valuate.message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}

export function NotesPanel({ data }: { data: Data }) {
  const handlers = useRefreshing();
  const [body, setBody] = useState("");
  const add = api.governance.valuation.addNote.useMutation({
    ...handlers,
    onSuccess: (result) => {
      setBody("");
      handlers.onSuccess(result);
    },
  });

  return (
    <Card>
      <CardHeader>
        <CardTitle>Evaluation notes</CardTitle>
      </CardHeader>
      <CardContent className="space-y-4">
        <p className="text-muted-foreground text-sm">
          Only staff can see these notes.
        </p>
        {data.notes.length > 0 && (
          <ol className="space-y-3">
            {data.notes.map((note) => (
              <li key={note.id} className="border-l-2 pl-3">
                <p className="text-sm font-medium">
                  {displayName(note.author)}
                  <span className="text-muted-foreground font-normal">
                    , {formatGovernanceDateTime(note.createdAt)}
                  </span>
                </p>
                <p className="text-sm whitespace-pre-line">{note.body}</p>
              </li>
            ))}
          </ol>
        )}
        {data.abilities.valuate.ok && (
          <form
            className="space-y-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (body.trim()) {
                add.mutate({ proposalId: data.proposal.id, body });
              }
            }}
          >
            <Label htmlFor="note">Add a note</Label>
            <Textarea
              id="note"
              rows={3}
              value={body}
              maxLength={2000}
              onChange={(e) => setBody(e.target.value)}
            />
            <Button
              type="submit"
              variant="outline"
              className="h-11"
              disabled={!body.trim() || add.isPending}
            >
              Add note
            </Button>
          </form>
        )}
      </CardContent>
    </Card>
  );
}

const ANSWER_STATES = ["EVALUATING", "ACCEPTED", "REJECTED"] as const;
type AnswerState = (typeof ANSWER_STATES)[number];

export function AnswerPanel({ data }: { data: Data }) {
  const handlers = useRefreshing();
  const { proposal, process, abilities } = data;

  const initialState: AnswerState =
    (proposal.draftState as AnswerState | null) ??
    (proposal.state === "NOT_ANSWERED"
      ? "EVALUATING"
      : proposal.state);
  const [state, setState] = useState<AnswerState>(initialState);
  const [answer, setAnswer] = useState(
    proposal.draftAnswer ?? proposal.answer ?? "",
  );
  const [cost, setCost] = useState(
    centsToDollars(proposal.draftCostCents ?? proposal.costCents),
  );
  const [costReport, setCostReport] = useState(proposal.costReport ?? "");
  const [executionPeriod, setExecutionPeriod] = useState(
    proposal.executionPeriod ?? "",
  );

  const saveDraft =
    api.governance.valuation.saveDraftAnswer.useMutation(handlers);
  const publish = api.governance.valuation.publishAnswer.useMutation(handlers);
  const setEvaluating =
    api.governance.valuation.setEvaluating.useMutation(handlers);

  const costCents = dollarsToCents(cost);
  const costInvalid = cost.trim() !== "" && costCents === null;
  const pending = saveDraft.isPending || publish.isPending;
  const withdrawn = !!proposal.withdrawnAt;

  const base = {
    proposalId: proposal.id,
    state,
    answer: answer.trim() || null,
    costCents: process.answersWithCosts ? costCents : null,
  };

  return (
    <Card>
      <CardHeader>
        <CardTitle>Answer</CardTitle>
      </CardHeader>
      <CardContent className="space-y-5">
        <p className="text-sm">
          Public state:{" "}
          <span className="font-medium">
            {proposalStateLabel(proposal.state)}
          </span>
          {proposal.draftState && (
            <>
              . Draft: {" "}
              <span className="font-medium">
                {proposalStateLabel(proposal.draftState)}
              </span>
            </>
          )}
        </p>

        {withdrawn && (
          <p className="text-sm">
            The author withdrew this proposal, so it cannot be answered.
          </p>
        )}

        {!withdrawn &&
          abilities.valuate.ok &&
          proposal.state === "NOT_ANSWERED" && (
            <div className="space-y-2">
              <Button
                type="button"
                variant="outline"
                className="h-11"
                disabled={setEvaluating.isPending}
                onClick={() =>
                  setEvaluating.mutate({ proposalId: proposal.id })
                }
              >
                Mark as evaluating
              </Button>
              <p className="text-muted-foreground text-sm">
                Shows participants that this proposal is under review.
              </p>
            </div>
          )}

        {!withdrawn && abilities.valuate.ok && (
          <form
            className="space-y-4"
            onSubmit={(e) => {
              e.preventDefault();
              if (!costInvalid) saveDraft.mutate(base);
            }}
          >
            <div className="space-y-2">
              <Label htmlFor="answer-state">State</Label>
              <NativeSelect
                id="answer-state"
                value={state}
                onChange={(e) => setState(e.target.value as AnswerState)}
                className="h-11 min-w-56"
              >
                {ANSWER_STATES.map((s) => (
                  <NativeSelectOption key={s} value={s}>
                    {proposalStateLabel(s)}
                  </NativeSelectOption>
                ))}
              </NativeSelect>
            </div>

            <div className="space-y-2">
              <Label htmlFor="answer-text">Answer</Label>
              <Textarea
                id="answer-text"
                rows={6}
                value={answer}
                maxLength={5000}
                onChange={(e) => setAnswer(e.target.value)}
              />
            </div>

            {process.answersWithCosts && (
              <>
                <div className="space-y-2">
                  <Label htmlFor="answer-cost">Cost in dollars</Label>
                  <Input
                    id="answer-cost"
                    inputMode="decimal"
                    value={cost}
                    onChange={(e) => setCost(e.target.value)}
                    className="h-11 max-w-48"
                    aria-invalid={costInvalid}
                    aria-describedby={costInvalid ? "answer-cost-error" : undefined}
                  />
                  {costInvalid && (
                    <p id="answer-cost-error" className="text-destructive text-sm">
                      Enter an amount like 1250 or 1250.50.
                    </p>
                  )}
                </div>
                {abilities.publishAnswer.ok && (
                  <>
                    <div className="space-y-2">
                      <Label htmlFor="answer-cost-report">Cost report</Label>
                      <Textarea
                        id="answer-cost-report"
                        rows={3}
                        value={costReport}
                        maxLength={2000}
                        onChange={(e) => setCostReport(e.target.value)}
                      />
                    </div>
                    <div className="space-y-2">
                      <Label htmlFor="answer-period">Execution period</Label>
                      <Input
                        id="answer-period"
                        value={executionPeriod}
                        maxLength={200}
                        onChange={(e) => setExecutionPeriod(e.target.value)}
                        className="h-11"
                      />
                    </div>
                  </>
                )}
              </>
            )}

            <div className="flex flex-wrap gap-3">
              <Button
                type="submit"
                variant="outline"
                className="h-11"
                disabled={pending}
              >
                Save draft answer
              </Button>
              {abilities.publishAnswer.ok && (
                <Button
                  type="button"
                  className="h-11"
                  disabled={pending}
                  onClick={() => {
                    if (costInvalid) return;
                    publish.mutate({
                      ...base,
                      costReport: costReport.trim() || null,
                      executionPeriod: executionPeriod.trim() || null,
                    });
                  }}
                >
                  Publish answer
                </Button>
              )}
            </div>
            {!abilities.publishAnswer.ok && (
              <p className="text-muted-foreground text-sm">
                {abilities.publishAnswer.reason === "phase"
                  ? "Answers can be published once the process reaches the evaluating phase."
                  : "An administrator publishes the final answer."}
              </p>
            )}
          </form>
        )}

        {!abilities.valuate.ok && (
          <p className="text-muted-foreground text-sm">
            {abilities.valuate.message}
          </p>
        )}
      </CardContent>
    </Card>
  );
}
