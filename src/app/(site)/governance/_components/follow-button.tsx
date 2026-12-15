"use client";

import Link from "next/link";
import { Bell, BellOff } from "lucide-react";
import { toast } from "sonner";

import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button, buttonVariants } from "~/components/ui/button";

type FollowTarget =
  | { processId: string }
  | { proposalId: string }
  | { meetingId: string };

type Props = {
  target: FollowTarget;
  initialFollowing: boolean;
  signedIn: boolean;
  ability: { ok: boolean; message: string | null };
  signInHref: string;
  className?: string;
};

export function FollowButton({
  target,
  initialFollowing,
  signedIn,
  ability,
  signInHref,
  className,
}: Props) {
  const utils = api.useUtils();
  const status = api.governance.follow.status.useQuery(target, {
    enabled: signedIn,
  });
  const toggle = api.governance.follow.toggle.useMutation({
    onSuccess: (result) => {
      utils.governance.follow.status.setData(target, (old) =>
        old ? { ...old, following: result.following } : old,
      );
      // Refetch the ability: a blocked member may unfollow but not follow again.
      void utils.governance.follow.status.invalidate(target);
      toast.success(
        result.following
          ? "You will get updates about this."
          : "You stopped following this.",
      );
    },
    onError: (error) => toast.error(error.message),
  });

  if (!signedIn) {
    return (
      <Link
        href={signInHref}
        className={cn(
          buttonVariants({ variant: "outline" }),
          "h-11",
          className,
        )}
      >
        <Bell className="mr-1 size-4" aria-hidden />
        Sign in to follow
      </Link>
    );
  }

  const current = status.data?.ability ?? ability;
  if (!current.ok) {
    return <p className="text-muted-foreground text-sm">{current.message}</p>;
  }

  const following = status.data?.following ?? initialFollowing;
  const Icon = following ? BellOff : Bell;
  return (
    <Button
      type="button"
      variant="outline"
      className={cn("h-11", className)}
      aria-pressed={following}
      disabled={toggle.isPending}
      onClick={() => toggle.mutate(target)}
    >
      <Icon className="mr-1 size-4" aria-hidden />
      {following ? "Following. Stop following" : "Follow"}
    </Button>
  );
}
