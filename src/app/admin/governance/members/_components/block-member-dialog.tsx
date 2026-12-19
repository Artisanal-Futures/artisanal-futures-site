"use client";

import { useState } from "react";

import { api } from "~/trpc/react";
import { useDebounce } from "~/hooks/use-debounce";
import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "~/components/ui/dialog";
import { Input } from "~/components/ui/input";
import { Label } from "~/components/ui/label";

import { BlockConfirmStep } from "./block-confirm-step";

type Picked = { id: string; label: string };

function displayName(u: { name: string | null; username: string | null }) {
  return u.name ?? u.username ?? "Unnamed member";
}

export function BlockMemberDialog() {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<Picked | null>(null);
  const trimmed = query.trim();
  const debounced = useDebounce(trimmed, 250);
  const enabled = debounced.length >= 2;

  const search = api.governance.block.searchUsers.useQuery(
    { q: debounced },
    { enabled },
  );

  function reset() {
    setQuery("");
    setPicked(null);
  }

  return (
    <Dialog
      open={open}
      onOpenChange={(next) => {
        // Reset on open, not on close, so the content doesn't jump back to
        // the search step while the dialog animates out.
        if (next) reset();
        setOpen(next);
      }}
    >
      <DialogTrigger asChild>
        <Button type="button" className="h-11">
          Block a member
        </Button>
      </DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Block a member</DialogTitle>
          <DialogDescription>
            {picked
              ? "Add an optional note, then confirm."
              : "Search by name, username or email. Staff cannot be blocked."}
          </DialogDescription>
        </DialogHeader>

        {picked ? (
          <BlockConfirmStep
            userId={picked.id}
            name={picked.label}
            onBack={() => setPicked(null)}
            onDone={() => setOpen(false)}
          />
        ) : (
          <div className="space-y-3">
            <div className="space-y-1">
              <Label htmlFor="block-search">Find a member</Label>
              <Input
                id="block-search"
                className="h-11"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                autoComplete="off"
              />
            </div>
            <div aria-live="polite">
              {trimmed.length < 2 ? (
                <p className="text-muted-foreground text-sm">
                  Type at least 2 characters.
                </p>
              ) : !enabled || search.isFetching ? (
                <p className="text-muted-foreground text-sm">Searching...</p>
              ) : search.error ? (
                <p role="alert" className="text-destructive text-sm">
                  {search.error.message}
                </p>
              ) : search.data?.length === 0 ? (
                <p className="text-muted-foreground text-sm">
                  No members found.
                </p>
              ) : (
                <ul className="max-h-72 divide-y overflow-y-auto border-y">
                  {search.data?.map((u) => (
                    <li key={u.id}>
                      {u.blocked ? (
                        <div className="flex min-h-11 items-center justify-between gap-3 px-1 py-2">
                          <Identity user={u} />
                          <span className="text-muted-foreground text-sm">
                            Already blocked
                          </span>
                        </div>
                      ) : (
                        <button
                          type="button"
                          className="hover:bg-muted flex min-h-11 w-full items-center justify-between gap-3 px-1 py-2 text-left"
                          onClick={() =>
                            setPicked({ id: u.id, label: displayName(u) })
                          }
                        >
                          <Identity user={u} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function Identity({
  user,
}: {
  user: { name: string | null; username: string | null; role: string };
}) {
  return (
    <span className="min-w-0">
      <span className="block truncate text-sm font-medium">
        {displayName(user)}
      </span>
      <span className="text-muted-foreground block truncate text-sm">
        {user.username ? `@${user.username}` : "No username"},{" "}
        {user.role.toLowerCase()}
      </span>
    </span>
  );
}
