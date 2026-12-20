"use client";

import * as React from "react";
import { setTierAction } from "@/app/actions";
import { QuickAdd, type QuickAddMode } from "@/components/interactions/quick-add";
import { PersonPanel } from "@/components/people/person-panel";
import { type TierChangeRequest, TierReasonDialog } from "@/components/people/tier-reason-dialog";
import type { Tier } from "@/core/constants";
import type { Cadence } from "@/core/scoring";
import { isTyping } from "@/lib/utils";
import type { Circle } from "@/server/db/schema";
import type { Integrations } from "@/server/integrations/status";
import type { PersonSummary } from "@/server/repositories/people";
import type { WhatsAppSettings } from "@/server/repositories/settings";

interface AppContextValue {
  people: PersonSummary[];
  peopleById: Map<number, PersonSummary>;
  circles: Circle[];
  cadence: Cadence;
  whatsapp: WhatsAppSettings;
  integrations: Integrations;
  openPerson: (id: number) => void;
  openQuickAdd: (mode?: QuickAddMode, participantIds?: number[]) => void;
  /** Asks for an optional reason, then changes the tier. Resolves false if cancelled. */
  requestTierChange: (personId: number, toTier: Tier | null) => Promise<boolean>;
  /** Bumped after mutations made outside the panel so it can refetch. */
  revision: number;
  bump: () => void;
}

const AppContext = React.createContext<AppContextValue | null>(null);

export function useApp() {
  const ctx = React.useContext(AppContext);
  if (!ctx) throw new Error("useApp must be used inside <AppProvider>");
  return ctx;
}

export function AppProvider({
  people,
  circles,
  cadence,
  whatsapp,
  integrations,
  children,
}: {
  people: PersonSummary[];
  circles: Circle[];
  cadence: Cadence;
  whatsapp: WhatsAppSettings;
  integrations: Integrations;
  children: React.ReactNode;
}) {
  const [panelId, setPanelId] = React.useState<number | null>(null);
  const [quickAdd, setQuickAdd] = React.useState<{ mode: QuickAddMode; participantIds: number[] } | null>(null);
  const [tierRequest, setTierRequest] = React.useState<(TierChangeRequest & { resolve: (ok: boolean) => void }) | null>(
    null,
  );
  const [revision, setRevision] = React.useState(0);

  const peopleById = React.useMemo(() => new Map(people.map((p) => [p.id, p])), [people]);
  const bump = React.useCallback(() => setRevision((r) => r + 1), []);

  const requestTierChange = React.useCallback(
    (personId: number, toTier: Tier | null) =>
      new Promise<boolean>((resolve) => {
        const p = peopleById.get(personId);
        if (!p || p.tier === toTier) return resolve(false);
        setTierRequest({ personId, name: p.displayName, fromTier: p.tier, toTier, resolve });
      }),
    [peopleById],
  );

  const openQuickAdd = React.useCallback((mode: QuickAddMode = "root", participantIds: number[] = []) => {
    setQuickAdd({ mode, participantIds });
  }, []);

  React.useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setQuickAdd((q) => (q ? null : { mode: "root", participantIds: [] }));
      } else if (
        e.key.toLowerCase() === "l" &&
        !e.metaKey &&
        !e.ctrlKey &&
        !e.altKey &&
        !isTyping(e) &&
        !document.querySelector("[role=dialog]")
      ) {
        // L = log an interaction from any page.
        e.preventDefault();
        setQuickAdd({ mode: "log", participantIds: [] });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const value: AppContextValue = {
    people,
    peopleById,
    circles,
    cadence,
    whatsapp,
    integrations,
    openPerson: setPanelId,
    openQuickAdd,
    requestTierChange,
    revision,
    bump,
  };

  return (
    <AppContext.Provider value={value}>
      {children}
      <PersonPanel personId={panelId} onClose={() => setPanelId(null)} />
      <QuickAdd
        state={quickAdd}
        onClose={() => setQuickAdd(null)}
        onChangeMode={(mode) => setQuickAdd((q) => (q ? { ...q, mode } : q))}
      />
      <TierReasonDialog
        request={tierRequest}
        onConfirm={async (reason) => {
          if (!tierRequest) return;
          await setTierAction(tierRequest.personId, tierRequest.toTier, reason);
          bump();
          tierRequest.resolve(true);
          setTierRequest(null);
        }}
        onCancel={() => {
          tierRequest?.resolve(false);
          setTierRequest(null);
        }}
      />
    </AppContext.Provider>
  );
}
