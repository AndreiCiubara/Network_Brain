# Network Brain — feature reference

## Phase 1 features

| Where           | What                                                                                                                                                                                                                                        |
| --------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `/` Brain       | Radial view: me in the centre, rings for tiers 1–4, untriaged on the dashed outer ring. Colour = primary circle, size = strength, opacity = decay, outline = overdue/at risk. Click a node to edit; drag it to another ring to change tier. |
| `/triage`       | One card per untriaged person. `1`–`4` tier · `G` cycle gender · `C` add circle · `S` skip · `Z` undo · `E` open full editor.                                                                                                               |
| `/people`       | Sortable table, filters for tier/circle/status, `/` to search, checkboxes for bulk add/remove circle.                                                                                                                                       |
| `⌘K` / `Ctrl+K` | Type a name + Enter to add a person, or pick "Log interaction…" (Enter adds participants, `⌘Enter` saves).                                                                                                                                  |
| Side panel      | Inline editing (saves on blur), tier history, handles (★ = primary), circles, recent interactions.                                                                                                                                          |

## Phase 2 features

| Where          | What                                                                                                                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `L` (any page) | Log an interaction: pick people, kind, date (defaults to today), note. `⌘Enter` saves.                                                                                                                            |
| `/dashboard`   | At risk, overdue, "ping this week" (top 3), this week's plan from your last review, birthdays in the next 14 days, promotion candidates with progress bars. Hover a row for one-click **✓ Messaged** or **Log…**. |
| `/review`      | Weekly review in 5 steps: at-risk triage → pick 3 pings → pick a 1:1 → promotion candidates → wrap up. `N`/`→` next, `B`/`←` back. Completions build a weekly streak.                                             |
| `/settings`    | Cadence targets per tier (also the score half-life). Changes recalculate everything immediately.                                                                                                                  |
| Side panel     | Timeline of interactions and tier changes, with long gaps called out.                                                                                                                                             |

**Formulas** (in `src/core/health.ts`, unit-tested):

- Ping priority = (days since contact ÷ cadence) × tier weight (T1 4, T2 3, T3 1, T4 2). Never contacted counts as 2× overdue.
- Promotion progress = strength ÷ the score needed for the next tier (T1 60, T2 40). Tier 4 aims for T2.
- Streak = consecutive ISO weeks with a completed review; the current week doesn't break it until it's over.

## Phase 3 features

| Where                  | What                                                                                                                                                                                       |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Side panel → **Knows** | Link people who know each other (multi-select, kind, strength 1–3). "+ knows everyone in {circle}" links them to the rest of a circle in one click.                                        |
| `/people`              | Select a group → **They all know each other** links every pair (max 40 people).                                                                                                            |
| `/graph`               | Force-directed graph of people and links. Colour by circle or by detected cluster; node size = betweenness; amber rings = bridges. Hover to see someone's connections, click to open them. |
| `/graph` → Bridges     | People who connect otherwise separate groups, ranked by betweenness. "only link" = removing them would split a group off.                                                                  |
| `/graph` → Intros      | "X and Y should meet": unlinked pairs sharing interests or circles, with reasons. Mark them as already knowing each other, or dismiss.                                                     |

**How it's computed** (`src/core/graph`, unit-tested and cross-checked against brute force; details in [algorithms.md](algorithms.md)): betweenness via Brandes' algorithm; clusters via Louvain modularity optimisation; cut vertices and bridges via Hopcroft–Tarjan. Intro score = 3 per shared interest + 2/log₂(circle size + 1) per shared circle + 1 per mutual connection, max 3 suggestions per person.

## Phase 4 features

Local (nothing leaves your machine):

| Where                             | What                                                                                                                                                                                                                                                     |
| --------------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Side panel → **Ping on WhatsApp** | Opens `wa.me` with your message template (Settings → WhatsApp: default country code, `{name}` template). Also on dashboard rows and event guests ("Invite").                                                                                             |
| Side panel → Contact              | Handles are clickable: Instagram, LinkedIn, email, phone, Telegram, WhatsApp. New Company / Position fields.                                                                                                                                             |
| `/import` → WhatsApp              | Upload an exported chat (`.txt`, or the iPhone `.zip`). Map senders to people (auto-matched, incl. by phone number and your original contact labels); one `message` interaction per day of contact. **No message text is stored.** Re-importing is safe. |
| `/import` → LinkedIn              | Upload `Connections.csv`. Fuzzy-matches to people for you to confirm; fills LinkedIn URL, email, company, position. Nobody is created unless you choose "Create new person".                                                                             |
| `/events`                         | Plan an activity, get suggested invitees (mix of circles, people who know your guests, overdue people), track Shortlist → Invited → Going / Declined, "Mark done" logs an `event` interaction for everyone who went.                                     |

Opt-in (only after you add credentials to `.env.local`; copy `.env.example`):

| Feature                                   | Sends                                                                                                                                             | To                 |
| ----------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------ |
| Google Calendar sync (`/import` → Google) | Reads your past events; matches attendees' emails and names in titles. Matches wait in a **confirmation queue**; nothing is logged automatically. | Google             |
| Schedule 1:1 (side panel)                 | Creates "1:1 with {name}" on your calendar; emails an invite only if you tick it.                                                                 | Google             |
| Google Contacts (`/import` → Google)      | Reads names/phones/emails; you confirm matches before handles are added.                                                                          | Google             |
| Draft check-in (side panel)               | First name, tier, days since contact, your last 3 notes, interests.                                                                               | Anthropic (Claude) |
| From a note (log form, `L`)               | Only the note text and today's date. Names are matched locally. You review before saving.                                                         | Anthropic (Claude) |
| Ask Claude (`/events`)                    | The activity plus anonymous candidates (`p1`, `p2`… with tier, circles, interests). **No names.**                                                 | Anthropic (Claude) |

Claude calls use `claude-opus-5-5` with structured outputs, low effort, and server-side refusal fallback. Google tokens are stored in the local database (`data/`, gitignored); Import → Google → Disconnect deletes and revokes them.

## Phase 5 features

| Where      | What                                                                                                                                                                                                                                                                                                                                             |
| ---------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `/metrics` | People per tier at the end of each month (replayed from the tier log), promotions vs demotions per quarter, new people per month, interactions per week (1:1s & calls / groups & events / messages), circle diversity (effective number of circles per month) and where your time went (share by circle, 90 days). Every chart has a Table view. |

Charts use Recharts with a palette validated for colour-blind safety and contrast against the dark surface (tokens in `app/globals.css`).

## Notes on the spec

- Every tier change writes `tier_change_log`. Triage undo deletes the row it created, so mis-keys don't pollute metrics.
- Never-contacted people are `at_risk` only for tiers 1–2. Tiers 3–4 and untriaged people stay `healthy` until there's a contact to measure from.
- Untriaged people decay with a 90-day half-life.
- Primary circle = the oldest circle a person belongs to.
- CSV `notes` and `original_label` (if it differs from `display_name`) go into `description`. `Family` circle sets `is_family`.

## Scripts

`npm run dev` · `npm run build` · `npm run check` (typecheck, lint, tests) · `npm run test` · `npm run bench` · `npm run db:migrate` · `npm run db:seed [file.csv]` · `npm run db:generate` (after editing `src/server/db/schema.ts`)
