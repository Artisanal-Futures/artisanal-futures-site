"use client";

import { useState } from "react";
import { PencilIcon, PlusIcon } from "lucide-react";
import { toast } from "sonner";

import type { ShopOption } from "./shop-combobox";
import type { ShopConnectionKindValue } from "~/lib/constants/shop-connections";
import type { RouterOutputs } from "~/trpc/react";
import {
  SHOP_CONNECTION_KIND_COPY,
  SHOP_CONNECTION_KINDS,
  SHOP_CONNECTION_NOTE_MAX,
} from "~/lib/constants/shop-connections";
import { cn } from "~/lib/utils";
import { shopConnectionSchema } from "~/lib/validators/map-connections";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Label } from "~/components/ui/label";
import { NativeSelect } from "~/components/ui/native-select";
import { Textarea } from "~/components/ui/textarea";

import { PlaceDialog } from "./place-dialog";
import { ShopCombobox } from "./shop-combobox";

type Connection = RouterOutputs["mapConnection"]["listConnections"][number];

type Props = {
  connection?: Connection | null;
  shops: ShopOption[];
  places: { id: string; name: string }[];
};

type TargetType = "shop" | "place";

export function ConnectionDialog({ connection, shops, places }: Props) {
  const [open, setOpen] = useState(false);
  const [placeDialogOpen, setPlaceDialogOpen] = useState(false);
  const apiUtils = api.useUtils();

  const [fromShopId, setFromShopId] = useState("");
  const [kind, setKind] = useState<ShopConnectionKindValue>("SAME_PLACE");
  const [targetType, setTargetType] = useState<TargetType>("shop");
  const [toShopId, setToShopId] = useState("");
  const [toPlaceId, setToPlaceId] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);

  const handleOpenChange = (next: boolean) => {
    if (next) {
      setFromShopId(connection?.fromShopId ?? "");
      setKind(connection?.kind ?? "SAME_PLACE");
      setTargetType(connection?.toPlaceId ? "place" : "shop");
      setToShopId(connection?.toShopId ?? "");
      setToPlaceId(connection?.toPlaceId ?? "");
      setNote(connection?.note ?? "");
      setError(null);
    }
    setOpen(next);
  };

  const onSuccess = (message: string, toastId?: string | number) => {
    toast.success(message, { id: toastId });
    void apiUtils.mapConnection.invalidate();
    setOpen(false);
  };
  const onError = (message: string, toastId?: string | number) => {
    toast.error(message, { id: toastId });
    setError(message);
  };

  const createConnection = api.mapConnection.createConnection.useMutation({
    onMutate: () => ({ toastId: toast.loading("Saving connection...") }),
    onSuccess: ({ message }, _input, context) =>
      onSuccess(message, context?.toastId),
    onError: (e, _input, context) => onError(e.message, context?.toastId),
  });
  const updateConnection = api.mapConnection.updateConnection.useMutation({
    onMutate: () => ({ toastId: toast.loading("Saving connection...") }),
    onSuccess: ({ message }, _input, context) =>
      onSuccess(message, context?.toastId),
    onError: (e, _input, context) => onError(e.message, context?.toastId),
  });
  const isPending = createConnection.isPending || updateConnection.isPending;

  const handleSubmit = () => {
    const parsed = shopConnectionSchema.safeParse({
      fromShopId,
      kind,
      note,
      target:
        targetType === "shop"
          ? { type: "shop", shopId: toShopId }
          : { type: "place", placeId: toPlaceId },
    });
    if (!parsed.success) {
      const issue = parsed.error.issues[0];
      setError(
        issue?.path.includes("target") && issue.code !== "custom"
          ? `Choose a ${targetType}.`
          : (issue?.message ?? "Check the form."),
      );
      return;
    }
    setError(null);
    if (connection) {
      updateConnection.mutate({ id: connection.id, ...parsed.data });
    } else {
      createConnection.mutate(parsed.data);
    }
  };

  const fromName = shops.find((shop) => shop.id === fromShopId)?.name;
  const toName =
    targetType === "shop"
      ? shops.find((shop) => shop.id === toShopId)?.name
      : places.find((place) => place.id === toPlaceId)?.name;

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogTrigger asChild>
        {connection ? (
          <Button
            size="sm"
            className="h-8 bg-blue-500 text-xs text-white hover:bg-blue-600"
          >
            <PencilIcon className="mr-1 h-4 w-4" /> Edit
          </Button>
        ) : (
          <Button size="sm" className="h-8 text-xs">
            <PlusIcon className="mr-1 h-4 w-4" /> Add connection
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>
            {connection ? "Edit connection" : "Add connection"}
          </DialogTitle>
          <DialogDescription>
            Tie a shop to another shop or to a place.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label>From shop</Label>
            <ShopCombobox
              shops={shops}
              value={fromShopId}
              onChange={setFromShopId}
              excludeId={targetType === "shop" ? toShopId : undefined}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="connection-kind">Kind</Label>
            <NativeSelect
              id="connection-kind"
              className="w-full"
              value={kind}
              onChange={(e) =>
                setKind(e.target.value as ShopConnectionKindValue)
              }
            >
              {SHOP_CONNECTION_KINDS.map((value) => (
                <option key={value} value={value}>
                  {SHOP_CONNECTION_KIND_COPY[value].label}
                </option>
              ))}
            </NativeSelect>
            <p className="text-muted-foreground text-sm">
              {SHOP_CONNECTION_KIND_COPY[kind].hint}
            </p>
          </div>

          <div className="space-y-2">
            <Label>To</Label>
            <div
              role="radiogroup"
              aria-label="Connect to"
              className="bg-muted inline-flex rounded-md p-0.5"
            >
              {(["shop", "place"] as const).map((type) => (
                <button
                  key={type}
                  type="button"
                  role="radio"
                  aria-checked={targetType === type}
                  onClick={() => setTargetType(type)}
                  className={cn(
                    "rounded px-3 py-1 text-sm capitalize",
                    targetType === type
                      ? "bg-background shadow-xs"
                      : "text-muted-foreground",
                  )}
                >
                  {type}
                </button>
              ))}
            </div>

            {targetType === "shop" ? (
              <ShopCombobox
                shops={shops}
                value={toShopId}
                onChange={setToShopId}
                excludeId={fromShopId}
              />
            ) : (
              <div className="flex gap-2">
                <NativeSelect
                  aria-label="Place"
                  className="w-full"
                  value={toPlaceId}
                  onChange={(e) => setToPlaceId(e.target.value)}
                >
                  <option value="">Select a place</option>
                  {places.map((place) => (
                    <option key={place.id} value={place.id}>
                      {place.name}
                    </option>
                  ))}
                </NativeSelect>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  className="shrink-0"
                  onClick={() => setPlaceDialogOpen(true)}
                >
                  + New place
                </Button>
              </div>
            )}
          </div>

          <div className="space-y-2">
            <Label htmlFor="connection-note">Note (Optional)</Label>
            <Textarea
              id="connection-note"
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="Shown on the map card"
            />
            <p
              className={cn(
                "text-sm",
                note.length > SHOP_CONNECTION_NOTE_MAX
                  ? "text-destructive"
                  : "text-muted-foreground",
              )}
            >
              {note.length}/{SHOP_CONNECTION_NOTE_MAX}
            </p>
          </div>

          <p className="bg-muted rounded-md px-3 py-2 text-sm">
            {fromName ?? "First shop"} ·{" "}
            {SHOP_CONNECTION_KIND_COPY[kind].forward} ·{" "}
            {toName ?? (targetType === "shop" ? "Second shop" : "Place")}
          </p>

          {error && (
            <p role="alert" className="text-destructive text-sm">
              {error}
            </p>
          )}
        </div>

        <DialogFooter>
          <Button type="button" onClick={handleSubmit} disabled={isPending}>
            {isPending ? "Saving..." : "Save connection"}
          </Button>
        </DialogFooter>

        <PlaceDialog
          hideTrigger
          open={placeDialogOpen}
          onOpenChange={setPlaceDialogOpen}
          onSaved={(place) => setToPlaceId(place.id)}
        />
      </DialogContent>
    </Dialog>
  );
}
