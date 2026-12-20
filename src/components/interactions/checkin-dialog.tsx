"use client";

import { Copy, Sparkles } from "lucide-react";
import * as React from "react";
import { draftCheckInAction } from "@/app/actions";
import { PingButton } from "@/components/interactions/ping-button";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogTitle } from "@/components/ui/dialog";
import { Select } from "@/components/ui/input";
import type { PersonSummary } from "@/server/repositories/people";

const LANGUAGES = ["English", "Italiano", "Română"];
const LANG_KEY = "network-brain:draft-language";

/** Claude drafts a check-in message; you pick one and send it yourself via WhatsApp. */
export function CheckInDialog({ person }: { person: PersonSummary }) {
  const [open, setOpen] = React.useState(false);
  const [language, setLanguage] = React.useState("English");
  const [drafts, setDrafts] = React.useState<string[]>([]);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  React.useEffect(() => {
    try {
      const saved = localStorage.getItem(LANG_KEY);
      if (saved && LANGUAGES.includes(saved)) setLanguage(saved);
    } catch {}
  }, []);

  const generate = async () => {
    setBusy(true);
    setError(null);
    try {
      localStorage.setItem(LANG_KEY, language);
    } catch {}
    const r = await draftCheckInAction(person.id, language);
    if (r.ok) setDrafts(r.value);
    else setError(r.error);
    setBusy(false);
  };

  return (
    <>
      <Button
        size="sm"
        variant="secondary"
        onClick={() => {
          setOpen(true);
          if (!drafts.length) generate();
        }}
      >
        <Sparkles className="h-3.5 w-3.5" /> Draft check-in
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent>
          <div className="space-y-3">
            <DialogTitle className="text-base font-semibold">Check-in for {person.displayName}</DialogTitle>
            <DialogDescription className="text-xs text-muted">
              Drafted by Claude from their first name, tier, time since contact, your last 3 notes and their interests.
              Nothing is sent until you press send in WhatsApp.
            </DialogDescription>
            <div className="flex items-center gap-2">
              <Select value={language} onChange={(e) => setLanguage(e.target.value)} className="w-32 py-1">
                {LANGUAGES.map((l) => (
                  <option key={l}>{l}</option>
                ))}
              </Select>
              <Button size="sm" variant="ghost" onClick={generate} disabled={busy}>
                {busy ? "Drafting…" : drafts.length ? "Try again" : "Draft"}
              </Button>
            </div>
            {error && <p className="text-sm text-red-400">{error}</p>}
            {drafts.map((d, i) => (
              <div key={i} className="rounded-md border border-border bg-surface-2 p-3 text-sm">
                <p className="whitespace-pre-wrap">{d}</p>
                <div className="mt-2 flex gap-2">
                  <PingButton person={person} text={d} label="Open in WhatsApp" />
                  <button
                    type="button"
                    onClick={() => navigator.clipboard?.writeText(d)}
                    className="inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-xs text-muted hover:text-foreground"
                  >
                    <Copy className="h-3.5 w-3.5" /> Copy
                  </button>
                </div>
              </div>
            ))}
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
