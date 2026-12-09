import { z } from "zod";

import {
  MAP_PLACE_DESCRIPTION_MAX,
  SHOP_CONNECTION_KINDS,
  SHOP_CONNECTION_NOTE_MAX,
} from "~/lib/constants/shop-connections";

const optionalText = (max: number, message: string) =>
  z.string().trim().max(max, message).nullish();

/** "example.org" and "https://example.org" are both fine; the server adds the scheme. */
function looksLikeUrl(value: string): boolean {
  try {
    const url = new URL(
      /^https?:\/\//i.test(value) ? value : `https://${value}`,
    );
    return url.hostname.includes(".");
  } catch {
    return false;
  }
}

/** The editable fields of a map place. */
export const mapPlaceSchema = z.object({
  name: z
    .string()
    .trim()
    .min(1, "Name is required.")
    .max(120, "Keep the name under 120 characters."),
  description: optionalText(
    MAP_PLACE_DESCRIPTION_MAX,
    `Keep the description under ${MAP_PLACE_DESCRIPTION_MAX} characters.`,
  ),
  website: z
    .string()
    .trim()
    .max(300, "Keep the website under 300 characters.")
    .refine((value) => value === "" || looksLikeUrl(value), {
      message: "Enter a valid website, like example.org.",
    })
    .nullish(),
  street: optionalText(160, "Keep the street under 160 characters."),
  city: optionalText(80, "Keep the city under 80 characters."),
  state: optionalText(40, "Keep the state under 40 characters."),
  zip: optionalText(20, "Keep the zip under 20 characters."),
  upcoming: z.boolean(),
});

export type MapPlaceFormValues = z.infer<typeof mapPlaceSchema>;

export const connectionTargetSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("shop"), shopId: z.string().min(1) }),
  z.object({ type: z.literal("place"), placeId: z.string().min(1) }),
]);

/** A recorded connection. A shop can't be connected to itself. */
export const shopConnectionSchema = z
  .object({
    fromShopId: z.string().min(1, "Choose the first shop."),
    target: connectionTargetSchema,
    kind: z.enum(SHOP_CONNECTION_KINDS, { message: "Choose a kind." }),
    note: optionalText(
      SHOP_CONNECTION_NOTE_MAX,
      `Keep the note under ${SHOP_CONNECTION_NOTE_MAX} characters.`,
    ),
  })
  .refine(
    (value) =>
      value.target.type !== "shop" || value.target.shopId !== value.fromShopId,
    { message: "A shop can't be connected to itself.", path: ["target"] },
  );

export type ShopConnectionInput = z.infer<typeof shopConnectionSchema>;
