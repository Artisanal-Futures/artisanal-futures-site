"use client";

import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { z } from "zod";

import type { ProposalFormData } from "~/lib/validators/governance";
import { TITLE_MAX } from "~/lib/governance/constants";
import { cn } from "~/lib/utils";
import { proposalFormSchema } from "~/lib/validators/governance";
import { Button } from "~/components/ui/button";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { NativeSelect, NativeSelectOption } from "~/components/ui/native-select";
import { Textarea } from "~/components/ui/textarea";

type Category = { id: string; name: string };

type Props = {
  defaultValues?: Partial<ProposalFormData>;
  categories: Category[];
  maxChars: number;
  submitLabel: string;
  pending: boolean;
  onSubmit: (values: ProposalFormData) => void;
  /** Extra actions rendered next to the submit button. */
  secondary?: React.ReactNode;
  showCategory?: boolean;
};

function Counter({ length, max }: { length: number; max: number }) {
  const over = length > max;
  return (
    <span
      className={cn(
        "text-sm tabular-nums",
        over ? "text-destructive font-medium" : "text-muted-foreground",
      )}
      aria-live="polite"
    >
      {length} of {max} characters
    </span>
  );
}

export function ProposalForm({
  defaultValues,
  categories,
  maxChars,
  submitLabel,
  pending,
  onSubmit,
  secondary,
  showCategory = true,
}: Props) {
  const schema = proposalFormSchema.superRefine((value, ctx) => {
    if (value.body.trim().length > maxChars) {
      ctx.addIssue({
        code: z.ZodIssueCode.custom,
        path: ["body"],
        message: `Keep the proposal under ${maxChars} characters.`,
      });
    }
  });

  const form = useForm<ProposalFormData>({
    resolver: zodResolver(schema),
    defaultValues: {
      title: defaultValues?.title ?? "",
      body: defaultValues?.body ?? "",
      categoryId: defaultValues?.categoryId ?? null,
    },
  });

  const title = form.watch("title");
  const body = form.watch("body");

  return (
    <Form {...form}>
      <form
        onSubmit={form.handleSubmit(onSubmit)}
        className="max-w-3xl space-y-6"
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
                <Input {...field} className="h-11 text-base" autoComplete="off" />
              </FormControl>
              <FormDescription>
                A short, specific summary of what you propose.
              </FormDescription>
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
                <FormLabel className="text-base">Proposal</FormLabel>
                <Counter length={body.length} max={maxChars} />
              </div>
              <FormControl>
                <Textarea {...field} rows={10} className="text-base" />
              </FormControl>
              <FormDescription>
                Explain the idea and why it matters. Leave a blank line between
                paragraphs. Links are added automatically.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />

        {showCategory && categories.length > 0 && (
          <FormField
            control={form.control}
            name="categoryId"
            render={({ field }) => (
              <FormItem>
                <FormLabel className="text-base">Category</FormLabel>
                <FormControl>
                  <NativeSelect
                    value={field.value ?? ""}
                    onChange={(e) => field.onChange(e.target.value || null)}
                    onBlur={field.onBlur}
                    name={field.name}
                    className="h-11 min-w-64 text-base"
                  >
                    <NativeSelectOption value="">No category</NativeSelectOption>
                    {categories.map((c) => (
                      <NativeSelectOption key={c.id} value={c.id}>
                        {c.name}
                      </NativeSelectOption>
                    ))}
                  </NativeSelect>
                </FormControl>
                <FormMessage />
              </FormItem>
            )}
          />
        )}

        <div className="flex flex-wrap items-center gap-3">
          <Button type="submit" className="h-11" disabled={pending}>
            {pending ? "Saving" : submitLabel}
          </Button>
          {secondary}
        </div>
      </form>
    </Form>
  );
}
