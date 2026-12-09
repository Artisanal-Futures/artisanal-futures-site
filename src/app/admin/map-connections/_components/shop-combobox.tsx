"use client";

import { useMemo } from "react";

import {
  Combobox,
  ComboboxContent,
  ComboboxEmpty,
  ComboboxInput,
  ComboboxItem,
  ComboboxList,
} from "~/components/ui/combobox";

export type ShopOption = { id: string; name: string };

/** Searchable shop picker over every shop. */
export function ShopCombobox({
  shops,
  value,
  onChange,
  placeholder = "Search shops...",
  excludeId,
}: {
  shops: ShopOption[];
  value: string;
  onChange: (shopId: string) => void;
  placeholder?: string;
  /** A shop that can't be picked here, such as the other end of the link. */
  excludeId?: string;
}) {
  const items = useMemo(
    () => shops.filter((shop) => shop.id !== excludeId),
    [shops, excludeId],
  );
  const selected = items.find((shop) => shop.id === value) ?? null;

  return (
    <Combobox
      items={items}
      value={selected}
      onValueChange={(shop) => onChange(shop?.id ?? "")}
      itemToStringLabel={(shop) => shop.name}
      isItemEqualToValue={(item, val) => item.id === val.id}
    >
      <ComboboxInput placeholder={placeholder} className="w-full" />
      {/* Portaled outside the modal dialog, which turns off pointer events
          on everything else; without this, clicking an option does nothing. */}
      <ComboboxContent className="pointer-events-auto">
        <ComboboxEmpty>No shops found.</ComboboxEmpty>
        <ComboboxList>
          {(shop: ShopOption) => (
            <ComboboxItem key={shop.id} value={shop}>
              {shop.name}
            </ComboboxItem>
          )}
        </ComboboxList>
      </ComboboxContent>
    </Combobox>
  );
}
