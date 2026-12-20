"use client";

import * as React from "react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import type { Tier } from "@/core/constants";
import { tierLabel } from "@/lib/utils";

export interface TierChangeRequest {
  personId: number;
  name: string;
  fromTier: Tier | null;
  toTier: Tier | null;
}

export function TierReasonDialog({
  request,
  onConfirm,
  onCancel,
}: {
  request: TierChangeRequest | null;
  onConfirm: (reason: string) => void | Promise<void>;
  onCancel: () => void;
}) {
  const [reason, setReason] = React.useState("");
  React.useEffect(() => setReason(""), [request]);

  return (
    <Dialog open={!!request} onOpenChange={(open) => !open && onCancel()}>
      <DialogContent className="max-w-md">
        {request && (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              onConfirm(reason);
            }}
            className="space-y-3"
          >
            <DialogTitle className="text-base font-semibold">
              {request.name}: {tierLabel(request.fromTier)} → {tierLabel(request.toTier)}
            </DialogTitle>
            <DialogDescription className="text-sm text-muted">
              Optional reason, saved to the tier history. <kbd>Enter</kbd> to confirm, <kbd>Esc</kbd> to cancel.
            </DialogDescription>
            <Input
              autoFocus
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              placeholder="e.g. trip to Rome together"
            />
            <div className="flex justify-end gap-2">
              <Button type="button" variant="ghost" onClick={onCancel}>
                Cancel
              </Button>
              <Button type="submit">Change tier</Button>
            </div>
          </form>
        )}
      </DialogContent>
    </Dialog>
  );
}
