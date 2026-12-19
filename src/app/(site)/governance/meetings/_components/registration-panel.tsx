"use client";

import { useId, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarCheck } from "lucide-react";
import { toast } from "sonner";

import type { RegistrationAvailability } from "~/lib/governance/meetings";
import { cn } from "~/lib/utils";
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
import { Button, buttonVariants } from "~/components/ui/button";
import { Checkbox } from "~/components/ui/checkbox";

type SerializedAbility = { ok: boolean; message: string | null };

type Props = {
  meetingId: string;
  availability: RegistrationAvailability;
  remainingPlaces: number | null;
  registrationTerms: string | null;
  registration: { code: string } | null;
  signedIn: boolean;
  canParticipate: boolean;
  register: SerializedAbility;
  cancel: SerializedAbility;
  signInHref: string;
};

export function RegistrationPanel(props: Props) {
  const router = useRouter();
  const termsId = useId();
  const errorId = useId();
  const [accepted, setAccepted] = useState(false);
  const [termsError, setTermsError] = useState(false);
  const terms = props.registrationTerms?.trim() ?? "";

  const register = api.governance.meeting.register.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });
  const cancel = api.governance.meeting.cancelRegistration.useMutation({
    onSuccess: ({ message }) => {
      toast.success(message);
      router.refresh();
    },
    onError: (error) => toast.error(error.message),
  });

  if (props.registration) {
    return (
      <div className="space-y-4">
        <p className="inline-flex items-center gap-2 font-medium">
          <CalendarCheck className="size-5" aria-hidden />
          You are registered.
        </p>
        <div className="space-y-1">
          <p className="text-muted-foreground text-sm">Your registration code</p>
          <p className="font-mono text-xl font-semibold tracking-widest">
            {props.registration.code}
          </p>
        </div>
        {props.cancel.ok ? (
          <AlertDialog>
            <AlertDialogTrigger asChild>
              <Button type="button" variant="outline" className="h-11 w-full">
                Cancel registration
              </Button>
            </AlertDialogTrigger>
            <AlertDialogContent>
              <AlertDialogHeader>
                <AlertDialogTitle>Cancel your registration?</AlertDialogTitle>
                <AlertDialogDescription>
                  Your place goes back to others. You can register again while
                  places are left.
                </AlertDialogDescription>
              </AlertDialogHeader>
              <AlertDialogFooter>
                <AlertDialogCancel className="h-11">
                  Keep my place
                </AlertDialogCancel>
                <AlertDialogAction
                  className="h-11"
                  disabled={cancel.isPending}
                  onClick={() => cancel.mutate({ meetingId: props.meetingId })}
                >
                  Cancel registration
                </AlertDialogAction>
              </AlertDialogFooter>
            </AlertDialogContent>
          </AlertDialog>
        ) : (
          props.cancel.message && (
            <p className="text-muted-foreground text-sm">
              {props.cancel.message}
            </p>
          )
        )}
      </div>
    );
  }

  if (props.availability === "disabled") {
    return (
      <p className="text-sm">
        No registration needed. Everyone is welcome.
      </p>
    );
  }
  if (props.availability === "closed") {
    return <p className="text-sm">Registration for this meeting has closed.</p>;
  }
  if (props.availability === "full") {
    return <p className="text-sm font-medium">This meeting is full.</p>;
  }

  const placesLine =
    props.remainingPlaces === null
      ? null
      : `${props.remainingPlaces} ${props.remainingPlaces === 1 ? "place" : "places"} left`;

  if (!props.signedIn) {
    return (
      <div className="space-y-3">
        {placesLine && <p className="text-sm">{placesLine}</p>}
        <Link
          href={props.signInHref}
          className={cn(buttonVariants(), "h-11 w-full")}
        >
          Sign in to register
        </Link>
      </div>
    );
  }

  if (!props.register.ok) {
    return (
      <p className="text-muted-foreground text-sm">{props.register.message}</p>
    );
  }

  const submit = () => {
    if (terms && !accepted) {
      setTermsError(true);
      return;
    }
    register.mutate({ meetingId: props.meetingId, acceptTerms: accepted });
  };

  return (
    <div className="space-y-4">
      {placesLine && <p className="text-sm">{placesLine}</p>}
      {terms && (
        <div className="space-y-3">
          <p className="text-sm whitespace-pre-line">{terms}</p>
          <div className="flex min-h-11 items-center gap-3">
            <Checkbox
              id={termsId}
              checked={accepted}
              aria-invalid={termsError || undefined}
              aria-describedby={termsError ? errorId : undefined}
              onCheckedChange={(value) => {
                setAccepted(value === true);
                if (value === true) setTermsError(false);
              }}
              className="size-5"
            />
            <label htmlFor={termsId} className="text-sm">
              I accept the registration terms
            </label>
          </div>
          {termsError && (
            <p id={errorId} className="text-destructive text-sm" role="alert">
              Accept the registration terms to register.
            </p>
          )}
        </div>
      )}
      <Button
        type="button"
        className="h-11 w-full"
        onClick={submit}
        disabled={register.isPending}
      >
        {register.isPending ? "Registering" : "Register"}
      </Button>
    </div>
  );
}
