"use client";

import * as React from "react";
import { scheduleOneOnOneAction } from "@/app/actions";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";

/** "Schedule 1:1" → creates an event on Google Calendar. */
export function ScheduleDialog({
  person,
  open,
  onOpenChange,
}: {
  person: { id: number; displayName: string; email: string | null };
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const nextWeek = React.useMemo(() => {
    const d = new Date();
    d.setDate(d.getDate() + 7);
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
  }, []);
  const [date, setDate] = React.useState(nextWeek);
  const [time, setTime] = React.useState("18:00");
  const [minutes, setMinutes] = React.useState(60);
  const [invite, setInvite] = React.useState(false);
  const [status, setStatus] = React.useState<{ ok: boolean; text: string; link?: string } | null>(null);
  const [busy, setBusy] = React.useState(false);

  return (
    <Dialog
      open={open}
      onOpenChange={(o) => {
        onOpenChange(o);
        setStatus(null);
      }}
    >
      <DialogContent className="max-w-md">
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            setBusy(true);
            try {
              const r = await scheduleOneOnOneAction({
                personId: person.id,
                start: `${date}T${time}`,
                minutes,
                timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
                invite,
              });
              setStatus(
                r.ok
                  ? { ok: true, text: "Added to your Google Calendar.", link: r.value.htmlLink }
                  : { ok: false, text: r.error },
              );
            } catch (err) {
              setStatus({ ok: false, text: err instanceof Error ? err.message : String(err) });
            } finally {
              setBusy(false);
            }
          }}
        >
          <DialogTitle className="text-base font-semibold">1:1 with {person.displayName}</DialogTitle>
          <DialogDescription className="text-sm text-muted">
            Creates “1:1 with {person.displayName}” on your Google Calendar. It's logged as an interaction once you
            confirm it after a calendar sync.
          </DialogDescription>
          <div className="flex gap-2">
            <Input type="date" value={date} onChange={(e) => setDate(e.target.value)} required />
            <Input type="time" value={time} onChange={(e) => setTime(e.target.value)} required className="w-32" />
            <select
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
              className="rounded-md border border-border bg-surface px-2 text-sm"
            >
              {[30, 60, 90, 120, 180].map((m) => (
                <option key={m} value={m}>
                  {m < 60 ? `${m} min` : `${m / 60} h`}
                </option>
              ))}
            </select>
          </div>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={invite}
              disabled={!person.email}
              onChange={(e) => setInvite(e.target.checked)}
            />
            {person.email ? `Email an invite to ${person.email}` : "No email saved, so no invite will be sent"}
          </label>
          {status && (
            <p className={status.ok ? "text-sm text-emerald-400" : "text-sm text-red-400"}>
              {status.text}{" "}
              {status.link && (
                <a href={status.link} target="_blank" rel="noreferrer" className="underline">
                  Open
                </a>
              )}
            </p>
          )}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>
              Close
            </Button>
            <Button type="submit" disabled={busy || status?.ok}>
              Create event
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
