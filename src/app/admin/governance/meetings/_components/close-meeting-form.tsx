"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Plus, Save } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import type { MeetingCloseData } from "~/lib/validators/governance-meetings";
import { cn } from "~/lib/utils";
import { meetingCloseSchema } from "~/lib/validators/governance-meetings";
import { api } from "~/trpc/react";
import { useDirtyForm } from "~/hooks/use-dirty-form";
import { Button, buttonVariants } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Form,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "~/components/ui/form";
import { InputFormField } from "~/components/inputs/input-form-field";
import { MinimalTiptapFormField } from "~/components/inputs/minimal-tiptap-form-field";
import { MultiSelectFormField } from "~/components/inputs/multi-select-form-field";

import { NumberFormField } from "../../processes/_components/number-form-field";

const FORM_ID = "governance-meeting-close-form";

type Props = {
  meeting: {
    id: string;
    title: string;
    processId: string | null;
    closedAt: Date | null;
    minutes: unknown;
    attendeesCount: number | null;
    attendeesFromCheckIns?: boolean;
    contributingOrganizations: string | null;
    linkedProposalIds: string[];
  };
  proposals: {
    id: string;
    title: string;
    reference: string | null;
    processTitle: string;
  }[];
};

export function CloseMeetingForm({ meeting, proposals }: Props) {
  const router = useRouter();
  const utils = api.useUtils();

  const form = useForm<MeetingCloseData>({
    resolver: zodResolver(meetingCloseSchema),
    defaultValues: {
      id: meeting.id,
      minutes: meeting.minutes ?? null,
      attendeesCount: meeting.attendeesCount,
      contributingOrganizations: meeting.contributingOrganizations ?? "",
      linkedProposalIds: meeting.linkedProposalIds,
    },
  });

  const close = api.governance.meeting.close.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      form.reset(form.getValues());
      void utils.governance.meeting.invalidate();
      router.push(`/admin/governance/meetings/${meeting.id}`);
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const isDirty = form.formState.isDirty;
  useDirtyForm(isDirty);

  const options = proposals.map((p) => ({
    value: p.id,
    label: `${p.reference ? `${p.reference} ` : ""}${p.title}${
      meeting.processId ? "" : ` (${p.processTitle})`
    }`,
  }));

  return (
    <>
      <div className={cn("admin-form-toolbar", isDirty ? "dirty" : "")}>
        <div className="toolbar-info">
          <Button variant="ghost" asChild className="h-11 shrink-0">
            <Link href={`/admin/governance/meetings/${meeting.id}`}>
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
              Back
            </Link>
          </Button>
          <div className="bg-border hidden h-6 w-px shrink-0 sm:block" />
          <h1 className="hidden text-base font-medium sm:block">
            {meeting.closedAt ? "Edit closing report" : "Close meeting"}
          </h1>
        </div>
        <div className="toolbar-actions">
          <Button
            type="submit"
            form={FORM_ID}
            className="h-11"
            disabled={close.isPending}
          >
            <Save className="mr-2 h-4 w-4" aria-hidden />
            {close.isPending
              ? "Saving"
              : meeting.closedAt
                ? "Save report"
                : "Close meeting"}
          </Button>
        </div>
      </div>

      <div className="admin-container">
        <Form {...form}>
          <form
            id={FORM_ID}
            onSubmit={(e) => void form.handleSubmit((d) => close.mutate(d))(e)}
            className="flex flex-col gap-4 lg:grid lg:grid-cols-6"
          >
            <div className="col-span-4 flex flex-col gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Minutes</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  <MinimalTiptapFormField
                    form={form}
                    name="minutes"
                    label="What was discussed and decided"
                    placeholder="Summary, decisions and next steps."
                    editorContentClassName="min-h-64 p-4"
                  />
                </CardContent>
              </Card>
            </div>

            <div className="col-span-2 flex flex-col gap-4">
              <Card>
                <CardHeader>
                  <CardTitle>Attendance</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  <NumberFormField
                    form={form}
                    name="attendeesCount"
                    label="Number of attendees"
                    min={0}
                    optional
                  />
                  {meeting.attendeesFromCheckIns ? (
                    <p className="text-muted-foreground -mt-4 text-sm">
                      From check-ins. You can change it.
                    </p>
                  ) : null}
                  <InputFormField
                    form={form}
                    name="contributingOrganizations"
                    label="Contributing organizations"
                    placeholder="e.g. Detroit Worker Co-op Alliance"
                  />
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle>Proposals</CardTitle>
                </CardHeader>
                <CardContent className="space-y-6">
                  <FormField
                    control={form.control}
                    name="linkedProposalIds"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Proposals discussed</FormLabel>
                        <MultiSelectFormField
                          options={options}
                          selected={field.value}
                          onChange={(next) =>
                            field.onChange(
                              typeof next === "function"
                                ? next(field.value)
                                : next,
                            )
                          }
                          placeholder={
                            options.length === 0
                              ? "No published proposals yet"
                              : "Choose proposals"
                          }
                        />
                        <FormDescription>
                          Linked proposals show this meeting on their page.
                        </FormDescription>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                  <div className="space-y-2">
                    <Link
                      href={`/admin/governance/proposals/new?meeting=${meeting.id}${
                        meeting.processId ? `&process=${meeting.processId}` : ""
                      }`}
                      className={cn(
                        buttonVariants({ variant: "outline" }),
                        "h-11 w-full",
                      )}
                    >
                      <Plus className="mr-2 h-4 w-4" aria-hidden />
                      Create a proposal from this meeting
                    </Link>
                    <p className="text-muted-foreground text-sm">
                      For ideas the meeting agreed to put forward. It is
                      published right away and shows this meeting as its source.
                    </p>
                  </div>
                </CardContent>
              </Card>
            </div>
          </form>
        </Form>
      </div>
    </>
  );
}
