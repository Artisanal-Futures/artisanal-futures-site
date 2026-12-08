"use client";

import type { UseFormReturn } from "react-hook-form";
import { useId } from "react";

import type {
  ShopFormData,
  ShopLocationTypeValue,
} from "~/lib/validators/shop";
import {
  MAX_SERVICE_RADIUS_MILES,
  SHIPPING_SCOPE_LABELS,
  SHIPPING_SCOPES,
} from "~/lib/constants/shipping-scope";
import { cn } from "~/lib/utils";
import { SHOP_LOCATION_TYPES } from "~/lib/validators/shop";
import {
  Card,
  CardContent,
  CardDescription,
  CardHeader,
  CardTitle,
} from "~/components/ui/card";
import {
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "~/components/ui/form";
import { Input } from "~/components/ui/input";
import { RadioGroup, RadioGroupItem } from "~/components/ui/radio-group";
import { FancySwitchFormField } from "~/components/inputs/fancy-switch-form-field";
import { InputFormField } from "~/components/inputs/input-form-field";
import { SelectFormField } from "~/components/inputs/select-form-field";

type Props = {
  form: UseFormReturn<ShopFormData>;
  disabled?: boolean;
};

const LOCATION_TYPE_OPTIONS = Object.entries(SHOP_LOCATION_TYPES) as [
  ShopLocationTypeValue,
  (typeof SHOP_LOCATION_TYPES)[ShopLocationTypeValue],
][];

const SHIPS_TO_OPTIONS = SHIPPING_SCOPES.map((scope) => ({
  value: scope,
  label: SHIPPING_SCOPE_LABELS[scope],
}));

/** "City, ST", either part alone, or null. */
function formatLocality(city?: string | null, state?: string | null) {
  const parts = [city?.trim(), state?.trim()].filter(Boolean);
  return parts.length > 0 ? parts.join(", ") : null;
}

/**
 * Location type plus the address fields. The type decides what is public:
 * a storefront's street is shown and pinned exactly; a home-based shop's
 * street stays private (owner and admins only); an area-only shop has no
 * street at all, and the server clears any it was sent.
 */
export function ShopLocationCard({ form, disabled }: Props) {
  const locationType = form.watch("locationType") ?? "HOME_BASED";
  const address = form.watch("address");
  const locality =
    formatLocality(form.watch("city"), form.watch("state")) ?? "your city";

  const isArea = locationType === "AREA";
  const hasStreet = !!address?.trim();

  const publicNote = {
    STOREFRONT: `Public: your full street address, on your profile and as an exact pin on the Artisan Map.`,
    HOME_BASED: `Public: only ${locality}. Your street address is visible to you and site admins only; the map pin marks the general area.`,
    AREA: `Public: only ${locality}. The map pin marks the general area.${
      hasStreet
        ? " The street address on file will be removed when you save."
        : ""
    }`,
  }[locationType];

  return (
    <Card>
      <CardHeader>
        <CardTitle>Location</CardTitle>
        <CardDescription>
          Where customers can find you, and how much of it is shown publicly.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        <FormField
          control={form.control}
          name="locationType"
          render={({ field }) => (
            <FormItem>
              <FormLabel>Location type</FormLabel>
              <FormControl>
                <RadioGroup
                  onValueChange={field.onChange}
                  value={field.value}
                  disabled={disabled}
                  className="grid grid-cols-1 gap-3 md:grid-cols-3"
                >
                  {LOCATION_TYPE_OPTIONS.map(([value, option]) => {
                    const id = `location-type-${value}`;
                    return (
                      <label
                        key={value}
                        htmlFor={id}
                        className={cn(
                          "hover:bg-accent/50 flex cursor-pointer items-start gap-3 rounded-lg border p-3 transition-colors",
                          field.value === value &&
                            "border-primary bg-primary/5 hover:bg-primary/5",
                          disabled && "cursor-not-allowed opacity-60",
                        )}
                      >
                        <RadioGroupItem
                          value={value}
                          id={id}
                          className="mt-0.5"
                        />
                        <span className="flex flex-col gap-1">
                          <span className="text-sm leading-none font-medium">
                            {option.label}
                          </span>
                          <span className="text-muted-foreground text-xs">
                            {option.description}
                          </span>
                        </span>
                      </label>
                    );
                  })}
                </RadioGroup>
              </FormControl>
              <FormMessage />
            </FormItem>
          )}
        />

        <div className="grid grid-cols-1 gap-3">
          {!isArea && (
            <InputFormField
              form={form}
              name="address"
              label="Street Address"
              className="w-full"
              placeholder="e.g. 123 Main St"
              disabled={disabled}
            />
          )}
          <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
            <InputFormField
              form={form}
              name="city"
              label="City"
              className="col-span-1"
              placeholder="e.g. Detroit"
              disabled={disabled}
            />
            <InputFormField
              form={form}
              name="state"
              label="State"
              className="col-span-1"
              placeholder="e.g. MI"
              disabled={disabled}
            />
            <InputFormField
              form={form}
              name="zip"
              label="ZIP Code"
              className="col-span-1"
              placeholder="e.g. 48201"
              disabled={disabled}
            />
          </div>
          <InputFormField
            form={form}
            name="country"
            label="Country"
            className="w-full"
            placeholder="e.g. US"
            disabled={disabled}
          />
          <p className="text-muted-foreground text-sm">{publicNote}</p>
        </div>

        <ReachFields form={form} disabled={disabled} />
      </CardContent>
    </Card>
  );
}

/**
 * Sells online, how far it ships, and a service radius. Independent of the
 * location type: a storefront can also ship. The map uses these to show
 * online-only shops and service areas.
 */
function ReachFields({ form, disabled }: Props) {
  const headingId = useId();
  return (
    <div
      role="group"
      aria-labelledby={headingId}
      className="space-y-3 border-t pt-6"
    >
      <div className="space-y-1">
        <h3 id={headingId} className="text-sm leading-none font-medium">
          How customers get your work
        </h3>
        <p className="text-muted-foreground text-sm">
          Shown on the Artisan Map alongside your location.
        </p>
      </div>
      <FancySwitchFormField
        form={form}
        name="sellsOnline"
        label="Sells online"
        description="Customers can buy through your website or a marketplace."
        disabled={disabled}
      />
      <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
        <SelectFormField
          form={form}
          name="shipsTo"
          label="Ships to"
          description="The farthest you ship physical goods."
          className="col-span-1"
          values={SHIPS_TO_OPTIONS}
          disabled={disabled}
        />
        <FormField
          control={form.control}
          name="serviceRadiusMiles"
          render={({ field }) => (
            <FormItem className="col-span-1">
              <FormLabel>Service radius (miles)</FormLabel>
              <FormControl>
                <Input
                  type="number"
                  inputMode="numeric"
                  min={1}
                  max={MAX_SERVICE_RADIUS_MILES}
                  step={1}
                  placeholder="e.g. 25"
                  disabled={disabled}
                  name={field.name}
                  ref={field.ref}
                  onBlur={field.onBlur}
                  value={field.value ?? ""}
                  // Blank clears the radius; the schema checks the range.
                  onChange={(event) => {
                    const raw = event.target.value;
                    field.onChange(raw === "" ? null : Number(raw));
                  }}
                />
              </FormControl>
              <FormDescription>
                If you travel to customers or serve a set area. Leave blank if
                not.
              </FormDescription>
              <FormMessage />
            </FormItem>
          )}
        />
      </div>
    </div>
  );
}
