"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Save, Trash2 } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import type { ProcessFormData } from "~/lib/validators/governance";
import type { RouterOutputs } from "~/trpc/react";
import { PASS_RULE_LABELS, PASS_RULES } from "~/lib/governance/ratification";
import { normalizePrefix } from "~/lib/governance/reference";
import { cn, slugify } from "~/lib/utils";
import { processFormSchema } from "~/lib/validators/governance";
import { api } from "~/trpc/react";
import { useDirtyForm } from "~/hooks/use-dirty-form";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import { Form } from "~/components/ui/form";
import { DateTimeFormField } from "~/components/inputs/date-time-form-field";
import { InputFormField } from "~/components/inputs/input-form-field";
import { MinimalTiptapFormField } from "~/components/inputs/minimal-tiptap-form-field";
import { SelectFormField } from "~/components/inputs/select-form-field";
import { SwitchFormField } from "~/components/inputs/switch-form-field";

import { NumberFormField } from "./number-form-field";

type Process = NonNullable<RouterOutputs["governance"]["process"]["adminGet"]>;

const FORM_ID = "governance-process-form";

type Props = {
  initialData: Process | null;
  /** Panels rendered above the settings when editing (phase, categories). */
  aside?: React.ReactNode;
};

function toDefaults(p: Process | null): ProcessFormData {
  return {
    slug: p?.slug ?? "",
    title: p?.title ?? "",
    subtitle: p?.subtitle ?? "",
    description: p?.description ?? null,
    referencePrefix: p?.referencePrefix ?? "",
    collectingStartsAt: p?.collectingStartsAt ?? undefined,
    collectingEndsAt: p?.collectingEndsAt ?? undefined,
    supportingStartsAt: p?.supportingStartsAt ?? undefined,
    supportingEndsAt: p?.supportingEndsAt ?? undefined,
    evaluatingStartsAt: p?.evaluatingStartsAt ?? undefined,
    evaluatingEndsAt: p?.evaluatingEndsAt ?? undefined,
    proposalBodyMaxChars: p?.proposalBodyMaxChars ?? 1000,
    proposalLimitPerUser: p?.proposalLimitPerUser ?? null,
    editWindowMinutes: p ? p.editWindowMinutes : 15,
    supportLimitPerUser: p?.supportLimitPerUser ?? null,
    supportThreshold: p?.supportThreshold ?? null,
    canAccumulateBeyondThreshold: p?.canAccumulateBeyondThreshold ?? true,
    hideSupportCountsDuringSupporting:
      p?.hideSupportCountsDuringSupporting ?? false,
    endorsementsEnabled: p?.endorsementsEnabled ?? true,
    commentsEnabled: p?.commentsEnabled ?? true,
    amendmentsEnabled: p?.amendmentsEnabled ?? true,
    officialProposalsEnabled: p?.officialProposalsEnabled ?? true,
    amendmentsVisibility: p?.amendmentsVisibility ?? "ALL",
    answersWithCosts: p?.answersWithCosts ?? false,
    ratificationEnabled: p?.ratificationEnabled ?? false,
    ratificationPassRule: p?.ratificationPassRule ?? "MAJORITY_OF_CAST",
    ratificationQuorumPercent: p?.ratificationQuorumPercent ?? 50,
  };
}

export function ProcessForm({ initialData, aside }: Props) {
  const router = useRouter();
  const utils = api.useUtils();
  const [showDelete, setShowDelete] = useState(false);

  const form = useForm<ProcessFormData>({
    resolver: zodResolver(processFormSchema),
    defaultValues: toDefaults(initialData),
  });

  const create = api.governance.process.create.useMutation({
    onSuccess: ({ message, data }) => {
      toast.success(message);
      void utils.governance.process.invalidate();
      router.push(`/admin/governance/processes/${data.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const update = api.governance.process.update.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      form.reset(form.getValues());
      void utils.governance.process.invalidate();
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const remove = api.governance.process.delete.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      void utils.governance.process.invalidate();
      router.push("/admin/governance/processes");
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = (data: ProcessFormData) => {
    if (initialData) update.mutate({ ...data, id: initialData.id });
    else create.mutate(data);
  };

  const isPending = create.isPending || update.isPending;
  const isDirty = form.formState.isDirty;
  useDirtyForm(isDirty);

  const canDelete =
    !!initialData &&
    initialData.phase === "DRAFT" &&
    initialData._count.proposals === 0;

  return (
    <>
      <div className={cn("admin-form-toolbar", isDirty ? "dirty" : "")}>
        <div className="toolbar-info">
          <Button variant="ghost" asChild className="h-11 shrink-0">
            <Link href="/admin/governance/processes">
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
              Back
            </Link>
          </Button>
          <div className="bg-border hidden h-6 w-px shrink-0 sm:block" />
          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <h1 className="text-base font-medium">
              {initialData
                ? form.watch("title") || "Edit process"
                : "New process"}
            </h1>
            <span
              className={`admin-status-badge ${
                isDirty ? "isDirty" : "isPublished"
              }`}
            >
              {isDirty ? "Unsaved changes" : "Saved"}
            </span>
          </div>
        </div>

        <div className="toolbar-actions">
          {canDelete && (
            <Button
              type="button"
              variant="ghost"
              className="text-muted-foreground hover:text-destructive hover:bg-destructive/10 h-11"
              disabled={isPending}
              onClick={() => setShowDelete(true)}
            >
              <Trash2 className="h-4 w-4 sm:mr-2" aria-hidden />
              <span className="hidden sm:inline">Delete</span>
              <span className="sr-only sm:hidden">Delete process</span>
            </Button>
          )}
          <Button
            type="submit"
            form={FORM_ID}
            className="h-11"
            disabled={isPending}
          >
            <Save className="mr-2 h-4 w-4" aria-hidden />
            {isPending ? "Saving" : "Save"}
          </Button>
        </div>
      </div>

      <div className="admin-container space-y-6">
        {aside && (
          <div className="flex flex-col gap-4 lg:grid lg:grid-cols-2">
            {aside}
          </div>
        )}
        <Form {...form}>
          <form
            id={FORM_ID}
            onSubmit={(e) => void form.handleSubmit(onSubmit)(e)}
          >
            <div className="flex flex-col gap-4 lg:grid lg:grid-cols-6">
              <div className="col-span-3 flex flex-col gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Details</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <InputFormField
                      form={form}
                      name="title"
                      label="Title"
                      placeholder="e.g. 2027 Platform Priorities"
                      onChangeAdditional={(value) => {
                        if (initialData) return;
                        const slug = slugify(value);
                        form.setValue("slug", slug, { shouldDirty: true });
                        form.setValue(
                          "referencePrefix",
                          normalizePrefix(slug),
                          {
                            shouldDirty: true,
                          },
                        );
                      }}
                    />
                    <InputFormField
                      form={form}
                      name="slug"
                      label="URL slug"
                      description="Used in the address: /governance/processes/your-slug"
                    />
                    <InputFormField
                      form={form}
                      name="subtitle"
                      label="Subtitle"
                      placeholder="One line that explains the goal"
                    />
                    <InputFormField
                      form={form}
                      name="referencePrefix"
                      label="Reference prefix"
                      description="Proposal references look like AF-PREFIX-12."
                    />
                    <MinimalTiptapFormField
                      form={form}
                      name="description"
                      label="Description"
                      placeholder="What is this process about and how will decisions be made?"
                      editorContentClassName="min-h-40 p-4"
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Phase dates</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <p className="text-muted-foreground text-sm">
                      Shown to participants as a guide. Phases change only when
                      you advance them.
                    </p>
                    <DateTimeFormField
                      form={form}
                      name="collectingStartsAt"
                      label="Collecting proposals starts"
                    />
                    <DateTimeFormField
                      form={form}
                      name="collectingEndsAt"
                      label="Collecting proposals ends"
                    />
                    <DateTimeFormField
                      form={form}
                      name="supportingStartsAt"
                      label="Supporting starts"
                    />
                    <DateTimeFormField
                      form={form}
                      name="supportingEndsAt"
                      label="Supporting ends"
                    />
                    <DateTimeFormField
                      form={form}
                      name="evaluatingStartsAt"
                      label="Evaluation starts"
                    />
                    <DateTimeFormField
                      form={form}
                      name="evaluatingEndsAt"
                      label="Evaluation ends"
                    />
                  </CardContent>
                </Card>
              </div>

              <div className="col-span-3 flex flex-col gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Proposals</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <NumberFormField
                      form={form}
                      name="proposalBodyMaxChars"
                      label="Maximum proposal length (characters)"
                      min={100}
                    />
                    <NumberFormField
                      form={form}
                      name="proposalLimitPerUser"
                      label="Proposals per participant"
                      description="Leave empty for no limit."
                      placeholder="No limit"
                      optional
                    />
                    <NumberFormField
                      form={form}
                      name="editWindowMinutes"
                      label="Edit window after publishing (minutes)"
                      description="Leave empty to allow edits until the proposal is answered."
                      placeholder="No limit"
                      optional
                    />
                    <SwitchFormField
                      form={form}
                      name="officialProposalsEnabled"
                      label="Official proposals"
                      description="Admins can publish proposals on behalf of the collective or a meeting."
                    />
                    <SwitchFormField
                      form={form}
                      name="commentsEnabled"
                      label="Comments"
                    />
                    <SwitchFormField
                      form={form}
                      name="endorsementsEnabled"
                      label="Endorsements"
                      description="Participants can publicly endorse a proposal, separate from supporting it."
                    />
                    <SwitchFormField
                      form={form}
                      name="answersWithCosts"
                      label="Answers include costs"
                      description="Accepted proposals need a cost, a cost report and an execution period."
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Supports</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <NumberFormField
                      form={form}
                      name="supportLimitPerUser"
                      label="Supports per participant"
                      description="Leave empty for no limit."
                      placeholder="No limit"
                      optional
                    />
                    <NumberFormField
                      form={form}
                      name="supportThreshold"
                      label="Supports needed to qualify"
                      description="Leave empty if proposals do not need a minimum."
                      placeholder="No threshold"
                      optional
                    />
                    <SwitchFormField
                      form={form}
                      name="canAccumulateBeyondThreshold"
                      label="Keep collecting supports past the threshold"
                    />
                    <SwitchFormField
                      form={form}
                      name="hideSupportCountsDuringSupporting"
                      label="Hide support counts until evaluation"
                      description="Counts stay hidden while proposals are collected and supported."
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Amendments</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <SwitchFormField
                      form={form}
                      name="amendmentsEnabled"
                      label="Amendments"
                      description="Members can suggest changes to other proposals. The author accepts or rejects them."
                    />
                    <SelectFormField
                      form={form}
                      name="amendmentsVisibility"
                      label="Who can see amendments"
                      values={[
                        { value: "ALL", label: "Everyone" },
                        {
                          value: "PARTICIPANTS",
                          label: "Only the amendment's author and staff",
                        },
                      ]}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Member vote</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <p className="text-muted-foreground text-sm">
                      Staff can send accepted proposals to a secret vote by
                      artisan and admin members. Each member gets one vote.
                    </p>
                    <SwitchFormField
                      form={form}
                      name="ratificationEnabled"
                      label="Ratify accepted proposals by member vote"
                    />
                    <SelectFormField
                      form={form}
                      name="ratificationPassRule"
                      label="What makes a vote pass"
                      values={PASS_RULES.map((rule) => ({
                        value: rule,
                        label: PASS_RULE_LABELS[rule],
                      }))}
                    />
                    <NumberFormField
                      form={form}
                      name="ratificationQuorumPercent"
                      label="Quorum (% of members who must vote)"
                      description="For example, 25 means a quarter of the members must vote or the proposal is not ratified."
                      min={1}
                    />
                  </CardContent>
                </Card>
              </div>
            </div>
          </form>
        </Form>
      </div>

      <AlertDialog open={showDelete} onOpenChange={setShowDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete process</AlertDialogTitle>
            <AlertDialogDescription>
              Delete &quot;{initialData?.title}&quot; and its categories? This
              cannot be undone.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={remove.isPending}>
              Cancel
            </AlertDialogCancel>
            <AlertDialogAction
              disabled={remove.isPending}
              className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
              onClick={(e) => {
                e.preventDefault();
                if (initialData) remove.mutate({ id: initialData.id });
              }}
            >
              {remove.isPending ? "Deleting" : "Delete"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
