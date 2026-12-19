"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Award, Check } from "lucide-react";
import { toast } from "sonner";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button, buttonVariants } from "~/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "~/components/ui/popover";

type Props = {
  proposalId: string;
  count: number;
  endorsed: boolean;
  /** Endorsing is open in this phase and process. */
  open: boolean;
  signedIn: boolean;
  ability: { ok: boolean; message: string | null };
  signInHref: string;
};

function displayName(user: { name: string | null; username: string | null }) {
  return user.name ?? user.username ?? "Member";
}

function Endorsers({ proposalId, count }: { proposalId: string; count: number }) {
  const [opened, setOpened] = useState(false);
  const endorsers = api.governance.endorsement.listEndorsers.useQuery(
    { proposalId },
    { enabled: opened },
  );

  return (
    <Popover onOpenChange={(next) => next && setOpened(true)}>
      <PopoverTrigger asChild>
        <Button type="button" variant="link" className="h-11 px-0">
          See who endorsed
        </Button>
      </PopoverTrigger>
      <PopoverContent align="start" className="w-72">
        <p className="mb-2 font-medium">
          {count} {count === 1 ? "endorsement" : "endorsements"}
        </p>
        {endorsers.isPending && (
          <p className="text-muted-foreground text-sm">Loading</p>
        )}
        {endorsers.data && (
          <ul className="max-h-64 space-y-1 overflow-y-auto text-sm">
            {endorsers.data.endorsers.map((user) => (
              <li key={user.id}>{displayName(user)}</li>
            ))}
          </ul>
        )}
        {endorsers.data && endorsers.data.count > endorsers.data.endorsers.length && (
          <p className="text-muted-foreground mt-2 text-sm">
            And {endorsers.data.count - endorsers.data.endorsers.length} more
          </p>
        )}
      </PopoverContent>
    </Popover>
  );
}

export function EndorseButton(props: Props) {
  const router = useRouter();
  const utils = api.useUtils();
  const onSettled = {
    onSuccess: async (result: { endorsed: boolean }) => {
      toast.success(
        result.endorsed ? "You endorsed this proposal." : "Endorsement removed.",
      );
      await utils.governance.endorsement.listEndorsers.invalidate({
        proposalId: props.proposalId,
      });
      router.refresh();
    },
    onError: (error: { message: string }) => toast.error(error.message),
  };
  const endorse = api.governance.endorsement.endorse.useMutation(onSettled);
  const unendorse = api.governance.endorsement.unendorse.useMutation(onSettled);
  const pending = endorse.isPending || unendorse.isPending;

  return (
    <div className="space-y-3">
      <p className="text-lg font-semibold" aria-live="polite">
        {props.count} {props.count === 1 ? "endorsement" : "endorsements"}
      </p>
      {props.count > 0 && (
        <Endorsers proposalId={props.proposalId} count={props.count} />
      )}

      {props.open && !props.signedIn && (
        <Link
          href={props.signInHref}
          className={cn(buttonVariants({ variant: "outline" }), "h-11 w-full")}
        >
          Sign in to endorse
        </Link>
      )}

      {props.open && props.signedIn && !props.ability.ok && (
        <p className="text-muted-foreground text-sm">{props.ability.message}</p>
      )}

      {props.open && props.signedIn && props.ability.ok && (
        <Button
          type="button"
          variant="outline"
          className="h-11 w-full"
          aria-pressed={props.endorsed}
          disabled={pending}
          onClick={() =>
            props.endorsed
              ? unendorse.mutate({ proposalId: props.proposalId })
              : endorse.mutate({ proposalId: props.proposalId })
          }
        >
          {props.endorsed ? (
            <Check className="mr-1 size-4" aria-hidden />
          ) : (
            <Award className="mr-1 size-4" aria-hidden />
          )}
          {props.endorsed ? "Endorsed. Remove endorsement" : "Endorse"}
        </Button>
      )}

      {!props.open && (
        <p className="text-muted-foreground text-sm">
          Endorsing is not open right now.
        </p>
      )}
    </div>
  );
}
