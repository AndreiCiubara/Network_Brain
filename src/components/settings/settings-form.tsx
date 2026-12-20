"use client";

import * as React from "react";
import { setCadenceAction, setWhatsAppAction } from "@/app/actions";
import { Card } from "@/components/people/person-row";
import { useApp } from "@/components/shell/app-provider";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { TIERS } from "@/core/constants";
import { PROMOTION_READY_SCORE, TIER_WEIGHT } from "@/core/health";
import { type Cadence, DEFAULT_CADENCE, INTERACTION_POINTS } from "@/core/scoring";
import { tierLabel } from "@/lib/utils";

export function SettingsForm() {
  const { cadence } = useApp();
  const [draft, setDraft] = React.useState<Record<string, string>>(() => toDraft(cadence));
  const [status, setStatus] = React.useState<string | null>(null);
  React.useEffect(() => setDraft(toDraft(cadence)), [cadence]);

  const parsed = Object.fromEntries(TIERS.map((t) => [t, Number(draft[t])])) as Cadence;
  const valid = TIERS.every((t) => Number.isInteger(parsed[t]) && parsed[t] >= 1 && parsed[t] <= 3650);
  const dirty = TIERS.some((t) => parsed[t] !== cadence[t]);

  const save = async (value: Cadence) => {
    await setCadenceAction(value);
    setStatus("Saved. Scores and statuses are recalculated everywhere.");
  };

  return (
    <div className="h-full overflow-y-auto">
      <div className="mx-auto max-w-2xl space-y-4 p-4 md:p-6">
        <h1 className="text-lg font-semibold">Settings</h1>
        <Card title="Cadence targets">
          <form
            className="space-y-3 px-2"
            onSubmit={(e) => {
              e.preventDefault();
              if (valid) save(parsed);
            }}
          >
            <p className="text-xs text-muted">
              How often you want to be in touch, in days. Past this you're{" "}
              <span className="text-amber-400">overdue</span>, past twice this{" "}
              <span className="text-red-400">at risk</span>. It's also the half-life of the strength score.
            </p>
            {TIERS.map((t) => (
              <label key={t} className="flex items-center gap-3 text-sm">
                <span className="w-32">{tierLabel(t)}</span>
                <Input
                  type="number"
                  min={1}
                  max={3650}
                  value={draft[t]}
                  onChange={(e) => {
                    setDraft((d) => ({ ...d, [t]: e.target.value }));
                    setStatus(null);
                  }}
                  className="w-24"
                />
                <span className="text-xs text-muted">days (default {DEFAULT_CADENCE[t]})</span>
              </label>
            ))}
            <div className="flex items-center gap-2">
              <Button type="submit" disabled={!valid || !dirty}>
                Save
              </Button>
              <Button type="button" variant="ghost" onClick={() => save(DEFAULT_CADENCE)}>
                Reset to defaults
              </Button>
              {status && <span className="text-xs text-emerald-400">{status}</span>}
              {!valid && <span className="text-xs text-red-400">Use whole numbers from 1 to 3650.</span>}
            </div>
          </form>
        </Card>

        <WhatsAppSettingsCard />

        <Card title="How the numbers work">
          <ul className="space-y-1.5 px-2 text-xs text-muted">
            <li>
              <span className="text-foreground">Strength</span> (0–100): each interaction adds{" "}
              {Object.entries(INTERACTION_POINTS)
                .map(([k, v]) => `${k.replaceAll("_", " ")} ${v}`)
                .join(", ")}{" "}
              points, halving every cadence period.
            </li>
            <li>
              <span className="text-foreground">Ping priority</span> = (days since contact ÷ cadence) × tier weight (
              {TIERS.map((t) => `T${t} ${TIER_WEIGHT[t]}`).join(", ")}). Never-contacted counts as 2× overdue.
            </li>
            <li>
              <span className="text-foreground">Promotion progress</span> = strength ÷ the score needed for the next
              tier (T1 {PROMOTION_READY_SCORE[1]}, T2 {PROMOTION_READY_SCORE[2]}). Potentials (T4) aim for T2.
            </li>
            <li>Untriaged people have no cadence; their strength halves every 90 days.</li>
          </ul>
        </Card>
      </div>
    </div>
  );
}

function toDraft(c: Cadence): Record<string, string> {
  return Object.fromEntries(TIERS.map((t) => [t, String(c[t])]));
}

function WhatsAppSettingsCard() {
  const { whatsapp } = useApp();
  const [countryCode, setCountryCode] = React.useState(whatsapp.countryCode);
  const [template, setTemplate] = React.useState(whatsapp.template);
  const [saved, setSaved] = React.useState(false);
  React.useEffect(() => {
    setCountryCode(whatsapp.countryCode);
    setTemplate(whatsapp.template);
  }, [whatsapp]);
  const valid = /^\d{1,4}$/.test(countryCode);
  return (
    <Card title="WhatsApp">
      <form
        className="space-y-3 px-2 text-sm"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          await setWhatsAppAction({ countryCode, template });
          setSaved(true);
        }}
      >
        <label className="flex items-center gap-3">
          <span className="w-40">Default country code</span>
          <span className="text-muted">+</span>
          <Input
            value={countryCode}
            onChange={(e) => {
              setCountryCode(e.target.value);
              setSaved(false);
            }}
            className="w-20"
          />
          <span className="text-xs text-muted">for numbers saved without one</span>
        </label>
        <label className="flex items-center gap-3">
          <span className="w-40">Ping message</span>
          <Input
            value={template}
            onChange={(e) => {
              setTemplate(e.target.value);
              setSaved(false);
            }}
            className="flex-1"
          />
        </label>
        <p className="text-xs text-muted">
          <code>{"{name}"}</code> becomes the person's first name. The Ping button opens WhatsApp with this text;
          nothing is sent until you press send there.
        </p>
        <div className="flex items-center gap-2">
          <Button type="submit" disabled={!valid}>
            Save
          </Button>
          {saved && <span className="text-xs text-emerald-400">Saved.</span>}
          {!valid && <span className="text-xs text-red-400">Digits only, e.g. 39.</span>}
        </div>
      </form>
    </Card>
  );
}
