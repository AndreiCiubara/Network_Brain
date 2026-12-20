"use client";

import { strFromU8, unzipSync } from "fflate";
import * as React from "react";
import { importWhatsAppAction } from "@/app/actions";
import { PersonPicker, type PickerValue } from "@/components/import/person-picker";
import { Card } from "@/components/people/person-row";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { matchName } from "@/core/matching/name-match";
import {
  type DateOrder,
  type ParsedChat,
  parseWhatsAppChat,
  planMessageDays,
  type SenderMapping,
} from "@/core/parsers/whatsapp";
import { cn } from "@/lib/utils";

const ME_KEY = "network-brain:whatsapp-me";
const MAX_SENDERS = 60;

/** Reads a WhatsApp export: the .txt itself, or the .zip iPhone produces (uses its _chat.txt). */
async function readChatFile(file: File): Promise<string> {
  if (!/\.zip$/i.test(file.name)) return file.text();
  const entries = unzipSync(new Uint8Array(await file.arrayBuffer()), { filter: (f) => /\.txt$/i.test(f.name) });
  const name = Object.keys(entries).sort(
    (a, b) => Number(!/_chat\.txt$/i.test(a)) - Number(!/_chat\.txt$/i.test(b)),
  )[0];
  if (!name) throw new Error("No .txt chat inside this zip.");
  return strFromU8(entries[name]);
}

export function WhatsAppImport() {
  const { people, whatsapp } = useApp();
  const [fileName, setFileName] = React.useState<string | null>(null);
  const [text, setText] = React.useState<string | null>(null);
  const [order, setOrder] = React.useState<DateOrder | null>(null);
  const [mapping, setMapping] = React.useState<Record<string, PickerValue>>({});
  const [error, setError] = React.useState<string | null>(null);
  const [result, setResult] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);

  const chat: ParsedChat | null = React.useMemo(
    () => (text ? parseWhatsAppChat(text, order ?? "dmy") : null),
    [text, order],
  );

  const candidates = React.useMemo(() => {
    const out: Record<string, ReturnType<typeof matchName<(typeof people)[number]>>> = {};
    for (const s of chat?.senders.slice(0, MAX_SENDERS) ?? [])
      out[s.name] = matchName(s.name, people, { defaultCountryCode: whatsapp.countryCode });
    return out;
  }, [chat, people, whatsapp.countryCode]);

  // Preselect confident matches, "me" from last time, and — in a 1:1 chat — the other sender as me.
  React.useEffect(() => {
    if (!chat) return;
    let me: string | null = null;
    try {
      me = localStorage.getItem(ME_KEY);
    } catch {}
    const next: Record<string, PickerValue> = {};
    for (const s of chat.senders.slice(0, MAX_SENDERS)) {
      const c = candidates[s.name];
      if (me && s.name === me) next[s.name] = { type: "me" };
      else if (c?.matches[0] && c.matches[0].score >= 0.9 && !c.ambiguous)
        next[s.name] = { type: "person", id: c.matches[0].person.id };
      else next[s.name] = { type: "skip" };
    }
    const names = Object.keys(next);
    if (names.length === 2) {
      const [x, y] = names;
      if (next[x].type === "person" && next[y].type === "skip") next[y] = { type: "me" };
      if (next[y].type === "person" && next[x].type === "skip") next[x] = { type: "me" };
    }
    setMapping(next);
    // Only for a newly parsed chat: `candidates` also changes when people refresh after an import.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chat]);

  const senderMapping: SenderMapping = Object.fromEntries(
    Object.entries(mapping).map(([k, v]) => [k, v.type === "person" ? v.id : v.type === "me" ? "me" : null]),
  );
  const plan = chat ? planMessageDays(chat, senderMapping) : [];
  const mappedPeople = new Set(plan.flatMap((d) => d.personIds)).size;

  const onFile = async (file: File | undefined) => {
    setError(null);
    setResult(null);
    if (!file) return;
    try {
      const t = await readChatFile(file);
      const parsed = parseWhatsAppChat(t);
      if (parsed.messageCount === 0) throw new Error("No messages found. Is this a WhatsApp “Export chat” file?");
      setFileName(file.name);
      setOrder(parsed.dateOrder);
      setText(t);
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
      setText(null);
    }
  };

  const doImport = async () => {
    setBusy(true);
    try {
      const me = Object.entries(mapping).find(([, v]) => v.type === "me")?.[0];
      try {
        if (me) localStorage.setItem(ME_KEY, me);
      } catch {}
      const r = await importWhatsAppAction(plan);
      setResult(
        `Logged ${r.created} day${r.created === 1 ? "" : "s"} of contact${r.skipped ? ` · ${r.skipped} already logged` : ""}.`,
      );
    } catch (e) {
      setError(e instanceof Error ? e.message : String(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <Card title="Import a WhatsApp chat">
        <div className="space-y-2 px-2 text-sm">
          <p className="text-xs text-muted">
            In WhatsApp: open a chat → ⋮ / contact name →{" "}
            <span className="text-foreground">Export chat → Without media</span>. Choose the .txt (Android) or .zip
            (iPhone). The file is read in your browser; only dates and sender names are used, and no message text is
            stored.
          </p>
          <input
            type="file"
            accept=".txt,.zip,text/plain,application/zip"
            onChange={(e) => onFile(e.target.files?.[0])}
            className="block text-sm text-muted file:mr-3 file:rounded-md file:border-0 file:bg-surface-2 file:px-3 file:py-1.5 file:text-foreground"
          />
          {error && <p className="text-sm text-red-400">{error}</p>}
        </div>
      </Card>

      {chat && (
        <Card
          title={fileName ?? "Chat"}
          action={
            <span className="text-xs text-muted">
              {chat.messageCount} messages · {chat.firstDate} → {chat.lastDate}
            </span>
          }
        >
          <div className="space-y-3 px-2">
            <div className="flex items-center gap-2 text-xs text-muted">
              Dates read as
              {(["dmy", "mdy"] as const).map((o) => (
                <button
                  type="button"
                  key={o}
                  onClick={() => setOrder(o)}
                  className={cn(
                    "rounded px-2 py-0.5",
                    order === o ? "bg-accent/20 text-accent" : "hover:text-foreground",
                  )}
                >
                  {o === "dmy" ? "day/month" : "month/day"}
                </button>
              ))}
            </div>

            <div className="divide-y divide-border/50">
              {chat.senders.slice(0, MAX_SENDERS).map((s) => (
                <div key={s.name} className="flex items-center gap-3 py-1.5 text-sm">
                  <div className="min-w-0 flex-1">
                    <div className="truncate">{s.name}</div>
                    <div className="text-xs text-muted">{s.count} messages</div>
                  </div>
                  <PersonPicker
                    value={mapping[s.name] ?? { type: "skip" }}
                    onChange={(v) => setMapping((m) => ({ ...m, [s.name]: v }))}
                    candidates={candidates[s.name]?.matches ?? []}
                    allowMe
                    skipLabel="Ignore"
                  />
                </div>
              ))}
              {chat.senders.length > MAX_SENDERS && (
                <p className="py-1.5 text-xs text-muted">
                  +{chat.senders.length - MAX_SENDERS} more senders not shown (ignored).
                </p>
              )}
            </div>

            <div className="flex items-center gap-3 border-t border-border pt-3">
              <span className="text-sm text-muted">
                {plan.length
                  ? `${plan.length} day${plan.length === 1 ? "" : "s"} of contact with ${mappedPeople} ${mappedPeople === 1 ? "person" : "people"}`
                  : "Map at least one sender to a person."}
              </span>
              <Button className="ml-auto" disabled={!plan.length || busy} onClick={doImport}>
                Import
              </Button>
            </div>
            {result && <p className="text-sm text-emerald-400">{result}</p>}
          </div>
        </Card>
      )}
    </div>
  );
}
