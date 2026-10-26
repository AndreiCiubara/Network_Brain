# Network Brain

Personal, local-first network manager. See `CLAUDE.md` for the full spec and phases.

## Setup

```bash
npm install
npx next telemetry disable          # keep everything on this machine
cp seed/people.example.csv seed/people.csv   # then fill in your people
npm run db:migrate                  # creates data/network.db
npm run db:seed                     # imports seed/people.csv (safe to re-run; skips existing names)
npm run dev                         # http://localhost:3000
```

`data/` and `seed/people.csv` are gitignored. Set `DB_PATH=/some/file.db` to point at a different database (handy for experiments).

## Phase 1 features

| Where | What |
| --- | --- |
| `/` Brain | Radial view: me in the centre, rings for tiers 1–4, untriaged on the dashed outer ring. Colour = primary circle, size = strength, opacity = decay, outline = overdue/at risk. Click a node to edit; drag it to another ring to change tier. |
| `/triage` | One card per untriaged person. `1`–`4` tier · `G` cycle gender · `C` add circle · `S` skip · `Z` undo · `E` open full editor. |
| `/people` | Sortable table, filters for tier/circle/status, `/` to search, checkboxes for bulk add/remove circle. |
| `⌘K` / `Ctrl+K` | Type a name + Enter to add a person, or pick "Log interaction…" (Enter adds participants, `⌘Enter` saves). |
| Side panel | Inline editing (saves on blur), tier history, handles (★ = primary), circles, recent interactions. |

## Notes on the spec

- Every tier change writes `tier_change_log`. Triage undo deletes the row it created, so mis-keys don't pollute metrics.
- Never-contacted people are `at_risk` only for tiers 1–2. Tiers 3–4 and untriaged people stay `healthy` until there's a contact to measure from.
- Untriaged people decay with a 90-day half-life.
- Primary circle = the oldest circle a person belongs to.
- CSV `notes` and `original_label` (if it differs from `display_name`) go into `description`. `Family` circle sets `is_family`.

## Scripts

`npm run dev` · `npm run build` · `npm run test` · `npm run lint` (type-check) · `npm run db:migrate` · `npm run db:seed [file.csv]` · `npm run db:generate` (after editing `lib/db/schema.ts`)
