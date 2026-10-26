# Network Brain — CLAUDE.md

Personal, single-user app to manage my social network like a "brain": see everyone I know as a graph, organized by tier of closeness, edit people as nodes, log interactions, and get nudges that help me grow the network over time (more Tier 1 people, fewer lost friends).

Owner: Andrei (Milan, Bocconi BEMACS). Built incrementally with Claude Code. Follow the phases below in order; don't start a phase until the previous one meets its acceptance criteria.

---

## Principles

- **Local-first and private.** This holds personal data about ~150 real people. Everything runs on localhost. The SQLite DB and any imports live in `/data`, which is **gitignored**. Never commit real data, never send it to third-party services except the APIs explicitly listed in later phases.
- **Single user, no auth** in phases 1–3 (localhost only). Add simple auth only if it's ever deployed.
- **Interactions are the source of truth.** "Last contact", strength score, decay and metrics are all *computed* from the interactions log, not stored by hand.
- **Fast editing beats completeness.** Every field optional except name. Adding a person or logging an interaction must take < 10 seconds.
- **Notes hygiene.** Write notes you wouldn't be embarrassed by if they leaked.

---

## Stack

- Next.js (App Router) + TypeScript
- SQLite via Drizzle ORM (`/data/network.db`)
- Tailwind CSS + shadcn/ui
- `react-force-graph-2d` for the graph views (3D optional later)
- Zod for validation
- Recharts for metrics
- Later: Google Calendar / Contacts APIs, Anthropic API (Claude)

Scripts: `npm run dev`, `npm run db:migrate`, `npm run db:seed` (imports `seed/people.csv`), `npm run test`.

---

## Data model

```
person
  id, display_name (required), full_name, nickname
  tier            enum: 1 | 2 | 3 | 4 | null   (null = untriaged)
                  1 = close friend / close relative
                  2 = friend / relative
                  3 = known for years, not close
                  4 = interesting person (potential)
  gender          enum: m | f | other | null   (used only for circle-mix stats)
  birthday        date, nullable
  city, how_met, description (markdown), interests (text[] as JSON)
  is_family       boolean
  is_promotion_candidate boolean
  created_at, updated_at, archived_at

contact_handle
  id, person_id, kind enum: phone | whatsapp | instagram | linkedin | email | telegram | other
  value, is_primary

circle
  id, name, color, description         e.g. Crema/Pacioli, BEMACS, BAINSA, BIEF, Family, Katchy/TEF, Chess
person_circle
  person_id, circle_id

relationship   (edges between people, NOT including me)
  id, person_a_id, person_b_id, kind enum: friends | family | partners | colleagues | classmates | acquaintances
  strength 1-3, note

interaction
  id, date, kind enum: one_on_one | group | call | message | event | other
  note (markdown), location, source enum: manual | calendar | whatsapp_import | other
interaction_participant
  interaction_id, person_id

event_plan   (phase 4)
  id, title, date, status enum: idea | planned | done, note
event_invitee
  event_plan_id, person_id, status enum: suggested | invited | going | declined

tier_change_log
  id, person_id, from_tier, to_tier, changed_at, reason
```

Every tier change writes to `tier_change_log`. This powers the "growth over time" metrics.

---

## Core computations (put in `/lib/scoring.ts`, unit-tested)

**Cadence target per tier** (days, configurable in settings):
- Tier 1: 14
- Tier 2: 30
- Tier 3: 90
- Tier 4: 60 (I want to *build* these)

**Strength score** (0–100):
- Each interaction adds points by kind: one_on_one 25, call 15, event 12, group 10, message 4, other 5.
- Points decay exponentially with half-life = the tier's cadence target.
- Score = min(100, sum of decayed points).

**Status:**
- `overdue` if days since last interaction > cadence target
- `at_risk` if > 2× cadence target (or never contacted and tier ≤ 2)
- `healthy` otherwise

**Visual decay:** node opacity = 0.35 + 0.65 × (score / 100).

---

## Phases

### Phase 1 — MVP: import, triage, brain view
- Drizzle schema + migrations for all tables above.
- `db:seed` imports `seed/people.csv` (columns: `display_name,original_label,circles,tier,gender,notes`). `circles` is `;`-separated; create circles on the fly.
- **Triage page** (`/triage`): one card at a time for untriaged people. Keyboard: `1–4` set tier, `G` cycle gender, `C` add circle, `S` skip, `Z` undo. Progress bar. Goal: triage 150 people in ~15 min.
- **Radial "solar system" view** (`/`): me at center, 4 concentric rings for tiers, untriaged people in a dim outer ring. Node color = primary circle, size = strength score, opacity = decay. Hover shows name + last contact.
- **Person side panel**: click a node to open, edit all fields inline, manage handles and circles. Drag a node to another ring to change tier (asks for an optional reason, logs to `tier_change_log`).
- **People table** (`/people`): sortable, filterable by tier/circle/status, bulk edit circles.
- Global quick-add (`Cmd+K`): add person or log interaction.

**Acceptance:** seed imports cleanly; I can triage everyone; radial view renders all people by tier; edits persist.

### Phase 2 — Interactions and health
- Log interaction from anywhere (multi-select participants, kind, date defaults to today, note).
- Person timeline in side panel.
- Scoring as specified, with tests.
- **Dashboard** (`/dashboard`): at-risk list, overdue list, upcoming birthdays (14 days), "3 people to ping this week" (highest overdue × tier weight), promotion candidates and their progress.
- **Weekly review** (`/review`): guided 10-minute flow → review at-risk → pick 3 pings → pick 1 one-on-one to schedule → tick promotion candidates → done. Store completion dates and show a streak.

**Acceptance:** logging an interaction updates score, opacity and status everywhere instantly.

### Phase 3 — Graph of relationships
- Add/edit edges between people (from side panel: "knows…" multi-select).
- **Cluster view** (`/graph`): force-directed graph of people + edges, colored by circle.
- **Bridge detection:** compute betweenness centrality; highlight people who connect separate clusters.
- **Intro suggestions:** people who share interests/circles but have no edge → "X and Y should meet".

### Phase 4 — Integrations and Claude
- **WhatsApp:** "Ping" button opens `https://wa.me/<number>?text=<prefilled>`. Importer for exported chat `.txt` files: parse message dates per chat → create `message` interactions (aggregate per day, no message content stored).
- **LinkedIn:** import the official data-export `Connections.csv`, fuzzy-match to existing people, let me confirm matches, fill LinkedIn handle / company / position.
- **Instagram:** profile deep links only (no API for personal DMs).
- **Google Calendar:** OAuth; events whose attendees or title match people become interactions (confirmation queue, never auto-commit). "Schedule 1:1" creates a calendar event.
- **Google Contacts:** optional import/sync of phone numbers.
- **Claude (Anthropic API)**, key in `.env.local`, only the minimum person context sent:
  - Draft a check-in message for a person based on recent notes and time since contact.
  - Turn a quick free-text/voice note ("coffee with Tudor and Vlad, Tudor stressed about exams") into a structured interaction.
  - Suggest people for an event plan.
- **Event planner** (`/events`): create activity → suggested invitees (mix of circles, existing edges, overdue people) → track invites.

### Phase 5 — Growth metrics and "Find wifey"
- **Metrics** (`/metrics`): count per tier over time (from `tier_change_log`), promotions vs demotions per quarter, new people per month, interactions per week, circle diversity.
- **Find wifey** (`/wifey`) — focused on *my inputs*, not on rating women:
  - Gender mix per circle, with highlights for circles I should invest more time in.
  - **Connectors:** people with large, varied circles (high degree / betweenness, many circles) → invite them out more.
  - **Exposure tracker:** events attended, new people met, conversations started per week/month, with targets I set.
  - **Opportunities list:** mixed-group activities/associations to try, with status (idea / tried / keep doing / drop).
  - **Reflection log:** what settings went well and why.
  - Do NOT build per-person ranking/scoring of women or a "targets" list. People I meet go into the main network like anyone else.

---

## Conventions

- Server actions or route handlers for mutations; validate with Zod.
- Keep business logic in `/lib`, UI in `/components`, pages thin.
- Unit tests for scoring, CSV import, WhatsApp parser, LinkedIn matcher.
- Dark mode by default; keyboard shortcuts everywhere it makes sense.
- Before adding any new external API or dependency that sends data off the machine, ask me first.
