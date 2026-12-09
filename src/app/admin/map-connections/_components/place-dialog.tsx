"use client";

import { useState } from "react";
import { zodResolver } from "@hookform/resolvers/zod";
import { MapPinIcon, PencilIcon, PlusIcon } from "lucide-react";
import { useForm } from "react-hook-form";
import { toast } from "sonner";

import type { MapPlaceFormValues } from "~/lib/validators/map-connections";
import type { PlaceGeocodeStatus } from "~/server/map-connections/build";
import type { RouterOutputs } from "~/trpc/react";
import { MAP_PLACE_DESCRIPTION_MAX } from "~/lib/constants/shop-connections";
import { mapPlaceSchema } from "~/lib/validators/map-connections";
import { describeGeocodeStatus } from "~/server/map-connections/build";
import { api } from "~/trpc/react";
import { Alert, AlertDescription } from "~/components/ui/alert";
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
import { Form } from "~/components/ui/form";
import { InputFormField } from "~/components/inputs/input-form-field";
import { SwitchFormField } from "~/components/inputs/switch-form-field";
import { TextareaFormField } from "~/components/inputs/textarea-form-field";

type Place = RouterOutputs["mapConnection"]["listPlaces"][number];

type Props = {
  place?: Place | null;
  /** Controlled mode, for opening from another dialog. */
  open?: boolean;
  onOpenChange?: (open: boolean) => void;
  /** Hide the built-in trigger button. */
  hideTrigger?: boolean;
  onSaved?: (place: { id: string; name: string }) => void;
};

const toValues = (place?: Place | null): MapPlaceFormValues => ({
  name: place?.name ?? "",
  description: place?.description ?? "",
  website: place?.website ?? "",
  street: place?.street ?? "",
  city: place?.city ?? "",
  state: place?.state ?? "",
  zip: place?.zip ?? "",
  upcoming: place?.upcoming ?? false,
});

export function PlaceDialog({
  place,
  open: controlledOpen,
  onOpenChange,
  hideTrigger,
  onSaved,
}: Props) {
  const [innerOpen, setInnerOpen] = useState(false);
  const open = controlledOpen ?? innerOpen;
  const [result, setResult] = useState<PlaceGeocodeStatus | null>(null);
  const apiUtils = api.useUtils();

  const form = useForm<MapPlaceFormValues>({
    resolver: zodResolver(mapPlaceSchema),
    defaultValues: toValues(place),
  });

  const setOpen = (next: boolean) => {
    if (next) {
      form.reset(toValues(place));
      setResult(null);
    }
    setInnerOpen(next);
    onOpenChange?.(next);
  };

  const onSuccess = (
    {
      message,
      geocode,
      data,
    }: {
      message: string;
      geocode: PlaceGeocodeStatus;
      data: { id: string; name: string };
    },
    toastId?: string | number,
  ) => {
    toast.success(message, { id: toastId });
    void apiUtils.mapConnection.invalidate();
    setResult(geocode);
    onSaved?.(data);
  };

  const createPlace = api.mapConnection.createPlace.useMutation({
    onMutate: () => ({ toastId: toast.loading("Saving place...") }),
    onSuccess: (res, _input, context) => onSuccess(res, context?.toastId),
    onError: (error, _input, context) =>
      toast.error(error.message, { id: context?.toastId }),
  });
  const updatePlace = api.mapConnection.updatePlace.useMutation({
    onMutate: () => ({ toastId: toast.loading("Saving place...") }),
    onSuccess: (res, _input, context) => onSuccess(res, context?.toastId),
    onError: (error, _input, context) =>
      toast.error(error.message, { id: context?.toastId }),
  });

  const isPending = createPlace.isPending || updatePlace.isPending;

  const handleSubmit = (values: MapPlaceFormValues) => {
    if (place) updatePlace.mutate({ id: place.id, ...values });
    else createPlace.mutate(values);
  };

  const description = form.watch("description") ?? "";

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      {!hideTrigger && (
        <DialogTrigger asChild>
          {place ? (
            <Button
              size="sm"
              className="h-8 bg-blue-500 text-xs text-white hover:bg-blue-600"
            >
              <PencilIcon className="mr-1 h-4 w-4" /> Edit
            </Button>
          ) : (
            <Button size="sm" className="h-8 text-xs">
              <PlusIcon className="mr-1 h-4 w-4" /> Add place
            </Button>
          )}
        </DialogTrigger>
      )}
      <DialogContent className="max-h-[90vh] overflow-y-auto sm:max-w-lg">
        <DialogHeader>
          <DialogTitle>{place ? "Edit place" : "Add place"}</DialogTitle>
          <DialogDescription>
            A co-op, market, gallery or venue that shops connect to. It is
            pinned at its street address.
          </DialogDescription>
        </DialogHeader>

        {result ? (
          <>
            <Alert>
              <MapPinIcon className="h-4 w-4" />
              <AlertDescription>
                {describeGeocodeStatus(result)}
              </AlertDescription>
            </Alert>
            <DialogFooter>
              <Button onClick={() => setOpen(false)}>Done</Button>
            </DialogFooter>
          </>
        ) : (
          <Form {...form}>
            <form
              onSubmit={(e) => void form.handleSubmit(handleSubmit)(e)}
              className="space-y-4"
            >
              <InputFormField form={form} name="name" label="Name" />
              <TextareaFormField
                form={form}
                name="description"
                label="Description (Optional)"
                description={`${description.length}/${MAP_PLACE_DESCRIPTION_MAX}`}
              />
              <InputFormField
                form={form}
                name="website"
                label="Website (Optional)"
                placeholder="example.org"
              />
              <InputFormField form={form} name="street" label="Street" />
              <div className="grid grid-cols-6 gap-3">
                <div className="col-span-3">
                  <InputFormField form={form} name="city" label="City" />
                </div>
                <div className="col-span-1">
                  <InputFormField form={form} name="state" label="State" />
                </div>
                <div className="col-span-2">
                  <InputFormField form={form} name="zip" label="Zip" />
                </div>
              </div>
              <SwitchFormField
                form={form}
                name="upcoming"
                label="Opening soon"
                description="Shown with a dashed pin until it opens."
              />
              <DialogFooter>
                <Button type="submit" disabled={isPending}>
                  {isPending ? "Saving..." : "Save place"}
                </Button>
              </DialogFooter>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
