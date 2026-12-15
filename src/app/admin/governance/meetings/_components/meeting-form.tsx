"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Save } from "lucide-react";
import { type DefaultValues, useForm } from "react-hook-form";
import { toast } from "sonner";

import type { MeetingFormData } from "~/lib/validators/governance-meetings";
import type { RouterOutputs } from "~/trpc/react";
import {
  hasInPersonComponent,
  hasOnlineComponent,
} from "~/lib/governance/meetings";
import { cn } from "~/lib/utils";
import { meetingFormSchema } from "~/lib/validators/governance-meetings";
import { api } from "~/trpc/react";
import { useDirtyForm } from "~/hooks/use-dirty-form";
import { Button } from "~/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "~/components/ui/card";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "~/components/ui/form";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";
import { DateTimeFormField } from "~/components/inputs/date-time-form-field";
import { InputFormField } from "~/components/inputs/input-form-field";
import { MinimalTiptapFormField } from "~/components/inputs/minimal-tiptap-form-field";
import { SelectFormField } from "~/components/inputs/select-form-field";
import { SwitchFormField } from "~/components/inputs/switch-form-field";
import { TextareaFormField } from "~/components/inputs/textarea-form-field";

import { NumberFormField } from "../../processes/_components/number-form-field";

type Meeting = NonNullable<RouterOutputs["governance"]["meeting"]["adminGet"]>;
type ProcessOption = { id: string; title: string };

const FORM_ID = "governance-meeting-form";
const NO_PROCESS = "";

type Props = {
  initialData: Meeting | null;
  processes: ProcessOption[];
  aside?: React.ReactNode;
};

function toDefaults(m: Meeting | null): DefaultValues<MeetingFormData> {
  return {
    title: m?.title ?? "",
    description: m?.description ?? null,
    type: m?.type ?? "IN_PERSON",
    processId: m?.processId ?? null,
    locationName: m?.locationName ?? "",
    address: m?.address ?? "",
    locationHints: m?.locationHints ?? "",
    onlineUrl: m?.onlineUrl ?? "",
    startsAt: m?.startsAt,
    endsAt: m?.endsAt,
    registrationsEnabled: m?.registrationsEnabled ?? false,
    capacity: m?.capacity ?? null,
    registrationTerms: m?.registrationTerms ?? "",
    commentsEnabled: m?.commentsEnabled ?? true,
  };
}

export function MeetingForm({ initialData, processes, aside }: Props) {
  const router = useRouter();
  const utils = api.useUtils();

  const form = useForm<MeetingFormData>({
    resolver: zodResolver(meetingFormSchema),
    defaultValues: toDefaults(initialData),
  });

  const create = api.governance.meeting.create.useMutation({
    onSuccess: ({ message, data }) => {
      toast.success(message);
      void utils.governance.meeting.invalidate();
      router.push(`/admin/governance/meetings/${data.id}`);
    },
    onError: (error) => toast.error(error.message),
  });

  const update = api.governance.meeting.update.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      form.reset(form.getValues());
      void utils.governance.meeting.invalidate();
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  const onSubmit = (data: MeetingFormData) => {
    if (initialData) update.mutate({ ...data, id: initialData.id });
    else create.mutate(data);
  };

  const isPending = create.isPending || update.isPending;
  const isDirty = form.formState.isDirty;
  useDirtyForm(isDirty);

  const type = form.watch("type");
  const registrationsEnabled = form.watch("registrationsEnabled");

  return (
    <>
      <div className={cn("admin-form-toolbar", isDirty ? "dirty" : "")}>
        <div className="toolbar-info">
          <Button variant="ghost" asChild className="h-11 shrink-0">
            <Link href="/admin/governance/meetings">
              <ArrowLeft className="mr-2 h-4 w-4" aria-hidden />
              Back
            </Link>
          </Button>
          <div className="bg-border hidden h-6 w-px shrink-0 sm:block" />
          <div className="hidden min-w-0 items-center gap-2 sm:flex">
            <h1 className="text-base font-medium">
              {initialData
                ? form.watch("title") || "Edit meeting"
                : "New meeting"}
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
                      placeholder="e.g. Spring member assembly"
                    />
                    <FormField
                      control={form.control}
                      name="processId"
                      render={({ field }) => (
                        <FormItem>
                          <FormLabel>Process</FormLabel>
                          <FormControl>
                            <NativeSelect
                              className="h-11 w-full"
                              name={field.name}
                              ref={field.ref}
                              onBlur={field.onBlur}
                              value={field.value ?? NO_PROCESS}
                              onChange={(e) =>
                                field.onChange(
                                  e.target.value === NO_PROCESS
                                    ? null
                                    : e.target.value,
                                )
                              }
                            >
                              <NativeSelectOption value={NO_PROCESS}>
                                Not part of a process
                              </NativeSelectOption>
                              {processes.map((p) => (
                                <NativeSelectOption key={p.id} value={p.id}>
                                  {p.title}
                                </NativeSelectOption>
                              ))}
                            </NativeSelect>
                          </FormControl>
                          <FormDescription>
                            Meetings in a draft process stay hidden until the
                            process opens.
                          </FormDescription>
                          <FormMessage />
                        </FormItem>
                      )}
                    />
                    <MinimalTiptapFormField
                      form={form}
                      name="description"
                      label="Description and agenda"
                      placeholder="What will be discussed and how people can prepare."
                      editorContentClassName="min-h-40 p-4"
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>When</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <p className="text-muted-foreground text-sm">
                      Enter times in your own time zone. Participants see them
                      in Eastern time.
                    </p>
                    <DateTimeFormField
                      form={form}
                      name="startsAt"
                      label="Starts"
                      required
                      defaultTime="18:00:00"
                    />
                    <DateTimeFormField
                      form={form}
                      name="endsAt"
                      label="Ends"
                      required
                      defaultTime="20:00:00"
                    />
                  </CardContent>
                </Card>
              </div>

              <div className="col-span-3 flex flex-col gap-4">
                <Card>
                  <CardHeader>
                    <CardTitle>Where</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <SelectFormField
                      form={form}
                      name="type"
                      label="Format"
                      values={[
                        { value: "IN_PERSON", label: "In person" },
                        { value: "ONLINE", label: "Online" },
                        { value: "HYBRID", label: "In person and online" },
                      ]}
                    />
                    {hasInPersonComponent(type) && (
                      <>
                        <InputFormField
                          form={form}
                          name="locationName"
                          label="Place name"
                          placeholder="e.g. Community center, room 2"
                        />
                        <InputFormField
                          form={form}
                          name="address"
                          label="Address"
                        />
                        <TextareaFormField
                          form={form}
                          name="locationHints"
                          label="Directions"
                          description="Parking, entrance, accessibility notes."
                          rows={3}
                        />
                      </>
                    )}
                    {hasOnlineComponent(type) && (
                      <InputFormField
                        form={form}
                        name="onlineUrl"
                        label="Link to join"
                        placeholder="https://"
                        description={
                          registrationsEnabled
                            ? "Only registered participants see this link."
                            : "Only signed-in members see this link."
                        }
                      />
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle>Registration and comments</CardTitle>
                  </CardHeader>
                  <CardContent className="space-y-6">
                    <SwitchFormField
                      form={form}
                      name="registrationsEnabled"
                      label="Registration"
                      description="Members register to hold a place and get a registration code."
                    />
                    {registrationsEnabled && (
                      <>
                        <NumberFormField
                          form={form}
                          name="capacity"
                          label="Places available"
                          description="Leave empty for no limit."
                          placeholder="No limit"
                          optional
                        />
                        <TextareaFormField
                          form={form}
                          name="registrationTerms"
                          label="Registration terms"
                          description="Shown before registering. People must accept them to register. Leave empty for none."
                          rows={4}
                        />
                      </>
                    )}
                    <SwitchFormField
                      form={form}
                      name="commentsEnabled"
                      label="Comments"
                    />
                  </CardContent>
                </Card>
              </div>
            </div>
          </form>
        </Form>
      </div>
    </>
  );
}
