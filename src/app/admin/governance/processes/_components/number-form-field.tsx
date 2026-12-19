"use client";

import type { FieldValues, Path, UseFormReturn } from "react-hook-form";

import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "~/components/ui/form";
import { Input } from "~/components/ui/input";

type Props<CurrentForm extends FieldValues> = {
  form: UseFormReturn<CurrentForm>;
  name: Path<CurrentForm>;
  label: string;
  description?: string;
  /** When true an empty input stores null ("no limit"). */
  optional?: boolean;
  min?: number;
  placeholder?: string;
};

export function NumberFormField<CurrentForm extends FieldValues>({
  form,
  name,
  label,
  description,
  optional,
  min = 1,
  placeholder,
}: Props<CurrentForm>) {
  return (
    <FormField
      control={form.control}
      name={name}
      render={({ field }) => (
        <FormItem>
          <FormLabel>{label}</FormLabel>
          <FormControl>
            <Input
              type="number"
              inputMode="numeric"
              min={min}
              step={1}
              className="h-11"
              placeholder={placeholder}
              name={field.name}
              ref={field.ref}
              onBlur={field.onBlur}
              value={(field.value as number | null | undefined) ?? ""}
              onChange={(e) => {
                const raw = e.target.value;
                if (raw === "") {
                  field.onChange(optional ? null : undefined);
                  return;
                }
                field.onChange(Number.parseInt(raw, 10));
              }}
            />
          </FormControl>
          {description && <FormDescription>{description}</FormDescription>}
          <FormMessage />
        </FormItem>
      )}
    />
  );
}
