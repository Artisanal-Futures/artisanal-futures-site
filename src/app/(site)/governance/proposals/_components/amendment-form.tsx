"use client";

import { useDeferredValue, useRef } from "react";
import { useRouter } from "next/navigation";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { toast } from "sonner";
import { z } from "zod";

import type { AmendmentContent } from "~/lib/validators/governance-amendments";
import { TITLE_MAX } from "~/lib/governance/constants";
import { cn } from "~/lib/utils";
import { amendmentContentSchema } from "~/lib/validators/governance-amendments";
import { api } from "~/trpc/react";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
  AlertDialogTrigger,
} from "~/components/ui/alert-dialog";
import { Button } from "~/components/ui/button";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { Textarea } from "~/components/ui/textarea";

import { AmendmentDiff } from "./diff-view";

type Text = { title: string; body: string };

type Props = {
  amendable: Text & { id: string };
  draft: (Text & { id: string }) | null;
  maxChars: number;
};

function Counter({ length, max }: { length: number; max: number }) {
  return (
    <span
      className={cn(
        "text-sm tabular-nums",
        length > max ? "text-destructive font-medium" : "text-muted-foreground",
      )}
      aria-live="polite"
    >
      {length} of {max} characters
    </span>
  );
}

export function AmendmentForm({ amendable, draft, maxChars }: Props) {
  const router = useRouter();
  const intent = useRef<"save" | "publish">("publish");

  const schema = amendmentContentSchema.superRefine((value, ctx) => {
    if (value.body.length > maxChars) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: `Keep the amendment under ${maxChars} characters.`,
      });
    }
    if (
      value.title === amendable.title.trim() &&
      value.body === amendable.body.trim()
    ) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: "Change the title or the text to propose an amendment.",
      });
    }
  });

  const form = useForm<AmendmentContent>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: draft?.title ?? amendable.title,
      body: draft?.body ?? amendable.body,
    },
  });

  const title = form.watch("title");
  const body = form.watch("body");
  const preview = useDeferredValue({ title, body });

  const createDraft = api.governance.amendment.createDraft.useMutation();
  const publish = api.governance.amendment.publish.useMutation();
  const discard = api.governance.amendment.discardDraft.useMutation();
  const pending =
    createDraft.isPending || publish.isPending || publish.isSuccess;

  const onSubmit = async (values: AmendmentContent) => {
    try {
      const { emendationId } = await createDraft.mutateAsync({
        ...values,
        amendableId: amendable.id,
      });
      if (intent.current === "save") {
        toast.success("Draft saved. Publish it when you are ready.");
        router.refresh();
        return;
      }
      const result = await publish.mutateAsync({ emendationId });
      toast.success(result.message);
      router.push(`/governance/proposals/${emendationId}`);
    } catch (error) {
      toast.error(
        error instanceof Error ? error.message : "Something went wrong.",
      );
    }
  };

  return (
    <div className="grid gap-10 lg:grid-cols-2">
      <Form {...form}>
        <form
          onSubmit={form.handleSubmit(onSubmit)}
          className="space-y-6"
          noValidate
        >
          <FormField
            control={form.control}
            name="title"
            render={({ field }) => (
              <FormItem>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <FormLabel className="text-base">Title</FormLabel>
                  <Counter length={title.length} max={TITLE_MAX} />
                </div>
                <FormControl>
                  <Input
                    {...field}
                    className="h-11 text-base"
                    autoComplete="off"
                  />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <FormField
            control={form.control}
            name="body"
            render={({ field }) => (
              <FormItem>
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <FormLabel className="text-base">Text</FormLabel>
                  <Counter length={body.length} max={maxChars} />
                </div>
                <FormControl>
                  <Textarea {...field} rows={14} className="text-base" />
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />

          <div className="flex flex-wrap items-center gap-3">
            <Button
              type="submit"
              className="h-11"
              disabled={pending}
              onClick={() => (intent.current = "publish")}
            >
              {publish.isPending || publish.isSuccess
                ? "Publishing"
                : "Publish amendment"}
            </Button>
            <Button
              type="submit"
              variant="outline"
              className="h-11"
              disabled={pending}
              onClick={() => (intent.current = "save")}
            >
              Save draft
            </Button>
            {draft && (
              <AlertDialog>
                <AlertDialogTrigger asChild>
                  <Button type="button" variant="ghost" className="h-11">
                    Discard draft
                  </Button>
                </AlertDialogTrigger>
                <AlertDialogContent>
                  <AlertDialogHeader>
                    <AlertDialogTitle>Discard this draft?</AlertDialogTitle>
                    <AlertDialogDescription>
                      The draft amendment will be deleted. This cannot be
                      undone.
                    </AlertDialogDescription>
                  </AlertDialogHeader>
                  <AlertDialogFooter>
                    <AlertDialogCancel className="h-11">
                      Keep draft
                    </AlertDialogCancel>
                    <AlertDialogAction
                      className="h-11"
                      disabled={discard.isPending}
                      onClick={(e) => {
                        e.preventDefault();
                        discard.mutate(
                          { emendationId: draft.id },
                          {
                            onSuccess: ({ message, amendableId }) => {
                              toast.success(message);
                              router.push(`/governance/proposals/${amendableId}`);
                            },
                            onError: (error) => toast.error(error.message),
                          },
                        );
                      }}
                    >
                      {discard.isPending ? "Discarding" : "Discard"}
                    </AlertDialogAction>
                  </AlertDialogFooter>
                </AlertDialogContent>
              </AlertDialog>
            )}
          </div>
          <p className="text-muted-foreground text-sm">
            Once published, the author of the proposal can accept your
            amendment, which replaces their text with yours, or reject it.
          </p>
        </form>
      </Form>

      <section aria-labelledby="amendment-preview" className="space-y-4">
        <h2 id="amendment-preview" className="text-xl font-semibold">
          Your changes
        </h2>
        <AmendmentDiff
          before={{ title: amendable.title.trim(), body: amendable.body.trim() }}
          after={{ title: preview.title.trim(), body: preview.body.trim() }}
        />
      </section>
    </div>
  );
}
