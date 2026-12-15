"use client";

import { useRef, useState } from "react";
import { AlertTriangle, CheckCircle2, XCircle } from "lucide-react";
import { toast } from "sonner";

import type { DoorMessage } from "./check-in-format";
import type { RouterOutputs } from "~/trpc/react";
import { cn } from "~/lib/utils";
import { api } from "~/trpc/react";
import { Button } from "~/components/ui/button";
import { Input } from "~/components/ui/input";

import { formatCheckInTime, messageForCheckIn } from "./check-in-format";

type Roster = RouterOutputs["governance"]["checkIn"]["roster"];

const toneClass: Record<DoorMessage["tone"], string> = {
  success:
    "border-green-700 bg-green-50 text-green-950 dark:bg-green-950 dark:text-green-50",
  warning:
    "border-amber-700 bg-amber-50 text-amber-950 dark:bg-amber-950 dark:text-amber-50",
  error:
    "border-red-700 bg-red-50 text-red-950 dark:bg-red-950 dark:text-red-50",
};

const toneIcon = {
  success: CheckCircle2,
  warning: AlertTriangle,
  error: XCircle,
} as const;

export function CheckInDoor({
  meetingId,
  initialRoster,
}: {
  meetingId: string;
  initialRoster: Roster;
}) {
  const utils = api.useUtils();
  const codeRef = useRef<HTMLInputElement>(null);
  const [code, setCode] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState<DoorMessage | null>(null);

  const { data: roster = initialRoster } =
    api.governance.checkIn.roster.useQuery(
      { meetingId },
      { initialData: initialRoster, refetchInterval: 20_000 },
    );

  const refresh = () =>
    utils.governance.checkIn.roster.invalidate({ meetingId });
  const onError = (error: { message: string }) => toast.error(error.message);

  const byCode = api.governance.checkIn.byCode.useMutation({
    onSuccess: (result) => {
      setMessage(messageForCheckIn(result));
      if (result.status === "checked_in" || result.status === "already") {
        setCode("");
      }
      void refresh();
      codeRef.current?.focus();
    },
    onError,
  });

  const byId = api.governance.checkIn.byId.useMutation({
    onSuccess: (result) => {
      setMessage(messageForCheckIn(result));
      void refresh();
    },
    onError,
  });

  const undo = api.governance.checkIn.undo.useMutation({
    onSuccess: (result) => {
      setMessage(
        result.status === "undone"
          ? { tone: "warning", text: `Check-in undone: ${result.name}` }
          : { tone: "error", text: "That person is not checked in" },
      );
      void refresh();
    },
    onError,
  });

  const busy = byCode.isPending || byId.isPending || undo.isPending;
  const needle = search.trim().toLowerCase();
  const visible = needle
    ? roster.registrations.filter((r) => r.name.toLowerCase().includes(needle))
    : roster.registrations;

  const Icon = message ? toneIcon[message.tone] : null;

  return (
    <div className="admin-container">
      <div className="admin-header">
        <div>
          <h1>{roster.meeting.title}</h1>
          <p aria-live="polite">
            {roster.checkedInCount} of {roster.total} checked in
          </p>
        </div>
      </div>

      <div className="flex max-w-2xl flex-col gap-6">
        <form
          className="flex flex-col gap-3"
          onSubmit={(e) => {
            e.preventDefault();
            if (!code.trim() || byCode.isPending) return;
            byCode.mutate({ meetingId, code });
          }}
        >
          <label htmlFor="check-in-code" className="text-base font-medium">
            Registration code
          </label>
          <Input
            id="check-in-code"
            ref={codeRef}
            value={code}
            onChange={(e) => setCode(e.target.value)}
            autoCapitalize="characters"
            autoComplete="off"
            autoCorrect="off"
            spellCheck={false}
            enterKeyHint="go"
            placeholder="ABCD2345"
            className="h-16 font-mono text-2xl tracking-widest uppercase md:text-2xl"
          />
          <Button
            type="submit"
            size="lg"
            className="h-12 text-base"
            disabled={byCode.isPending || !code.trim()}
          >
            {byCode.isPending ? "Checking in" : "Check in"}
          </Button>
          <p
            role="status"
            aria-live="polite"
            className={cn(
              "flex min-h-12 items-center gap-2 rounded-md border-l-4 px-3 py-2 text-base",
              message ? toneClass[message.tone] : "border-transparent",
            )}
          >
            {message && Icon ? (
              <>
                <Icon className="h-5 w-5 shrink-0" aria-hidden />
                <span>{message.text}</span>
              </>
            ) : null}
          </p>
        </form>

        <section
          aria-labelledby="roster-heading"
          className="flex flex-col gap-3"
        >
          <h2 id="roster-heading" className="text-lg font-semibold">
            Registered people
          </h2>
          <div className="flex flex-col gap-1">
            <label htmlFor="roster-search" className="text-sm font-medium">
              Search by name
            </label>
            <Input
              id="roster-search"
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              autoComplete="off"
              className="h-11"
            />
          </div>
          {visible.length === 0 ? (
            <p className="text-muted-foreground text-sm">
              {roster.total === 0
                ? "Nobody has registered yet."
                : "Nobody matches that search."}
            </p>
          ) : (
            <ul className="divide-border border-border divide-y rounded-md border">
              {visible.map((r) => (
                <li
                  key={r.id}
                  className="flex min-h-14 items-center justify-between gap-3 px-3 py-2"
                >
                  <div className="min-w-0">
                    <p className="truncate font-medium">{r.name}</p>
                    <p className="text-muted-foreground text-sm">
                      {r.checkedInAt
                        ? `Checked in at ${formatCheckInTime(r.checkedInAt)}`
                        : "Not checked in"}
                      {r.blocked ? ". Blocked from governance" : ""}
                    </p>
                  </div>
                  {r.checkedInAt ? (
                    <Button
                      type="button"
                      variant="outline"
                      className="h-11 min-w-20"
                      disabled={busy}
                      onClick={() =>
                        undo.mutate({ meetingId, registrationId: r.id })
                      }
                    >
                      Undo
                    </Button>
                  ) : (
                    <Button
                      type="button"
                      className="h-11 min-w-24"
                      disabled={busy}
                      onClick={() =>
                        byId.mutate({ meetingId, registrationId: r.id })
                      }
                    >
                      Check in
                    </Button>
                  )}
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}
