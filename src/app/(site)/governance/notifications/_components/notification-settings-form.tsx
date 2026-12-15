"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Form } from "~/components/ui/form";
import { SwitchFormField } from "~/components/inputs/switch-form-field";

const settingsSchema = z.object({
  emailEnabled: z.boolean(),
  emailComments: z.boolean(),
});
type Settings = z.infer<typeof settingsSchema>;

export function NotificationSettingsForm({ initial }: { initial: Settings }) {
  const utils = api.useUtils();
  const form = useForm<Settings>({
    resolver: zodResolver(settingsSchema),
    defaultValues: initial,
  });
  const update = api.governance.notification.updateSettings.useMutation({
    onSuccess: async (saved) => {
      form.reset({
        emailEnabled: saved.emailEnabled,
        emailComments: saved.emailComments,
      });
      toast.success(saved.message);
      await utils.governance.notification.getSettings.invalidate();
    },
    onError: (error) => toast.error(error.message),
  });

  const emailEnabled = form.watch("emailEnabled");

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit((values) => update.mutate(values))}
        className="space-y-3"
      >
        <SwitchFormField
          form={form}
          name="emailEnabled"
          label="Email me about updates"
          description="Answers to proposals, amendments, meeting registrations and reminders, and phase changes."
        />
        {emailEnabled && (
          <SwitchFormField
            form={form}
            name="emailComments"
            label="Include comments and replies"
            description="Turn off to get comment notices in the app only."
          />
        )}
        <p className="text-muted-foreground text-sm">
          In-app notifications always stay on.
        </p>
        <Button
          type="submit"
          className="min-h-11 w-full"
          disabled={update.isPending}
        >
          {update.isPending ? "Saving…" : "Save email settings"}
        </Button>
      </form>
    </Form>
  );
}
