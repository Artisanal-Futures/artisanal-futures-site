"use client";

import { useState } from "react";

import { Button } from "~/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "~/components/ui/dialog";

import { BlockConfirmStep } from "../../members/_components/block-confirm-step";

export function BlockAuthorButton({
  authorId,
  authorName,
}: {
  authorId: string;
  authorName: string;
}) {
  const [open, setOpen] = useState(false);
  return (
    <>
      <Button
        type="button"
        variant="outline"
        className="h-11"
        onClick={() => setOpen(true)}
      >
        Block author
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Block author</DialogTitle>
            <DialogDescription>
              Add an optional note, then confirm.
            </DialogDescription>
          </DialogHeader>
          <BlockConfirmStep
            userId={authorId}
            name={authorName}
            onDone={() => setOpen(false)}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
