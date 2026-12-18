# Network Brain

**A local-first "second brain" for your relationships.** It treats your network like a system you can measure and improve: who matters, who you're drifting away from, who should meet whom, and where your time actually goes.

I built it because I kept losing touch with people I cared about, and no CRM was designed for a person rather than a sales team.

## What it does

- **Radial map of your network.** You sit in the centre, with rings for four tiers of closeness. Colour shows the circle, size shows relationship strength and opacity shows decay. Drag a person to another ring to change their tier.
- **Relationship health scoring.** Every relationship decays over time with a half-life tied to its tier. The app flags who is overdue or at risk and suggests the three people to ping this week.
- **Weekly review.** A 5-step ritual: triage at-risk contacts, pick pings, plan a 1:1 and review promotion candidates. Completed reviews build a streak.
- **Graph analytics.** A force-directed graph of who knows whom, with:
  - *bridges*: people who connect separate groups (Brandes betweenness, Tarjan cut vertices)
  - *clusters*: groups found automatically by greedy modularity
  - *intro suggestions*: "X and Y should meet", ranked by shared interests, circles and mutual friends
- **Imports.** WhatsApp chat exports (only dates are stored, never message text), LinkedIn connections, Google Calendar and Google Contacts. Every match goes through a confirmation step.
- **AI assist (opt-in).** Claude drafts check-in messages, turns a quick note into a logged interaction, and suggests event guests from anonymised candidates.
- **Metrics.** Tier changes over time, interactions per week, circle diversity, and where your time went.

## Privacy by design

Everything lives in a local SQLite file, and nothing leaves your machine unless you switch an integration on. Each AI or Google feature lists exactly what it sends. Event planning sends candidates to Claude as `p1`, `p2`… and never by name.

## Stack

Next.js 15 · React 19 · TypeScript · SQLite (better-sqlite3 + Drizzle ORM) · Tailwind · Radix UI · Recharts · Anthropic SDK · Vitest (19 test suites covering scoring, graph algorithms, imports and metrics)

## Run it

```bash
npm install
cp seed/people.example.csv seed/people.csv   # add your people
npm run db:migrate && npm run db:seed
npm run dev                                   # http://localhost:3000
```

Optional: copy `.env.example` to `.env.local` and add Google or Anthropic keys to turn on the integrations.

Full feature reference, formulas and keyboard shortcuts: [`docs/FEATURES.md`](docs/FEATURES.md).
