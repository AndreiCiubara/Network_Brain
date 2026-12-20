# Network Brain

A local-first relationship manager with a real graph engine underneath. It models the people you know as a weighted graph, scores every relationship from its interaction history, and tells you who you are drifting away from, who holds your circles together and who should meet whom. Your data never leaves your machine unless you switch an integration on.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/assets/hero-dark.svg">
  <img alt="Animated graph: a breadth-first wave reveals 259 nodes, Louvain colours 8 communities, node size grows with betweenness, cut vertices pulse, bridges are dashed and dots travel along shortest paths." src="docs/assets/hero-light.svg">
</picture>

<sub>Rendered by <code>npm run render:hero</code> from <code>src/core/graph</code> itself: the wave is a BFS, colours are Louvain communities, sizes are Brandes betweenness, rings and dashes are Hopcroft–Tarjan cut vertices and bridges, and the moving dots follow shortest paths. The network is a seeded stochastic block model, not real data.</sub>

## Why

I kept losing touch with people I cared about, and every CRM is designed for a sales team rather than a person. Network Brain treats a personal network as a system you can measure: interactions are the source of truth, and everything else (strength, decay, status, structure) is computed from them.

## What it does

| Surface                | What you get                                                                                                                                                                                      |
| ---------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Radial map**         | You in the centre, four rings for tiers of closeness. Colour is the circle, size is relationship strength, opacity is decay. Drag someone to another ring to change their tier.                   |
| **Health scoring**     | Each interaction adds points that decay with a half-life equal to the tier's cadence. People are flagged as overdue or at risk, and the three most valuable pings of the week are picked for you. |
| **Weekly review**      | A five-step, ten-minute ritual: triage at-risk contacts, pick pings, plan a 1:1, review promotion candidates. Completed reviews build a streak.                                                   |
| **Graph analytics**    | Who knows whom, with brokers (betweenness), communities (Louvain), single points of failure (cut vertices and bridges) and ranked intro suggestions.                                              |
| **Imports**            | WhatsApp exports (dates only, never message text), LinkedIn connections, Google Calendar and Contacts. Every match waits in a confirmation queue.                                                 |
| **AI assist** (opt-in) | Claude drafts check-ins, turns a quick note into a logged interaction and suggests event guests from anonymised candidates.                                                                       |
| **Metrics**            | Tier changes over time, interactions per week, circle diversity and where your time went.                                                                                                         |

The full reference, with every formula and keyboard shortcut, is in [docs/FEATURES.md](docs/FEATURES.md).

## The graph engine

`src/core/graph` is a dependency-free TypeScript library of pure functions over an immutable graph in compressed sparse row (CSR) form. Typed arrays keep the hot loops allocation-free. The core algorithms are tested against independent oracles (networkx values, brute force), not only hand-picked examples.

| Pass                     | Method                                                                         | Cost                        | Verified against                                                                                                       |
| ------------------------ | ------------------------------------------------------------------------------ | --------------------------- | ---------------------------------------------------------------------------------------------------------------------- |
| Betweenness              | Brandes (2001): BFS, or Dijkstra on a binary heap with distance = 1 / strength | O(nm), O(nm log n) weighted | networkx on Zachary's karate club to 1e-12; path counting by Floyd–Warshall on 60 random graphs                        |
| Communities              | Louvain (Blondel et al., 2008) with multi-level refinement                     | ≈ O(m) per pass             | Best known karate partition (Q = 0.4198); exact recovery of planted partitions; ahead of greedy CNM on 60 block models |
| Cut vertices and bridges | Hopcroft–Tarjan, iterative                                                     | O(n + m)                    | Brute-force removal on 150 random graphs; a 200,000-node path without stack overflow                                   |
| Layout                   | ForceAtlas2-style forces, seeded                                               | O(k·n²)                     | Deterministic output; linked nodes land closer than unlinked ones                                                      |
| Intro suggestions        | Shared interests, circles and mutual friends, with reasons                     | O(n²) pairs                 | Unit tests on ranking, exclusions and caps                                                                             |

Median timings from `npm run bench`, Node 22 on a 4-vCPU cloud VM:

| Graph        |  Edges | Betweenness | Betweenness (weighted) | Louvain | Cut vertices + bridges |
| ------------ | -----: | ----------: | ---------------------: | ------: | ---------------------: |
| 150 nodes    |    667 |      3.6 ms |                 6.5 ms |  121 µs |                  11 µs |
| 1,000 nodes  |  4,755 |      162 ms |                 344 ms |  2.1 ms |                  81 µs |
| 10,000 nodes | 47,565 |           — |                      — | 41.8 ms |                 1.0 ms |

Against the previous nested-`Map` implementation, betweenness is 6.4× faster, community detection is 53× faster at 150 nodes and 258× faster at 1,000, and cut-vertex detection no longer overflows the call stack on deep graphs. Method and raw numbers: [docs/benchmarks.md](docs/benchmarks.md). The algorithms, with references: [docs/algorithms.md](docs/algorithms.md).

## Architecture

```mermaid
flowchart LR
  app["src/app<br/>routes, thin"] --> components["src/components<br/>UI by feature"]
  app --> server["src/server<br/>db · repositories · integrations"]
  components --> core["src/core<br/>pure domain logic · graph engine"]
  components -. types only .-> server
  server --> core
  server --> db[("SQLite<br/>/data, gitignored")]
  server -. opt-in .-> ext["Google · Anthropic"]
```

Dependencies point one way. `src/core` has no I/O and no framework code, so it runs unchanged in tests, in the browser and in scripts. `src/server` owns every side effect. Client components may import server modules for types only. [`src/architecture.test.ts`](src/architecture.test.ts) enforces these rules, so a violation fails CI instead of relying on review.

```
src/
├── app/                 Next.js routes and API handlers
├── components/          UI grouped by feature: graph, people, interactions, review, …
├── core/                scoring, health, metrics, parsers, matching
│   └── graph/           CSR graph, centrality, communities, connectivity, layout
├── server/
│   ├── db/              Drizzle schema and the SQLite connection
│   ├── repositories/    queries and mutations, one module per aggregate
│   └── integrations/    Google Calendar and Contacts, Claude
└── lib/utils.ts
scripts/                 bench.ts, render-hero.ts
docs/                    architecture, algorithms, benchmarks, decision records
```

Request flow and the reasoning behind each boundary are in [docs/architecture.md](docs/architecture.md); decisions are recorded in [docs/decisions](docs/decisions).

## Privacy model

- Everything lives in one SQLite file under `/data`, which is gitignored along with `seed/people.csv`.
- No integration is on by default, and each one lists exactly what it sends.
- WhatsApp imports keep message dates, never message text.
- Event planning sends candidates to Claude as `p1`, `p2`, … and never by name.
- Imported matches are never committed automatically: each waits for confirmation.

## Getting started

Requires Node 22 (see `.nvmrc`).

```bash
npm ci
cp seed/people.example.csv seed/people.csv   # then add your people
npm run db:migrate && npm run db:seed
npm run dev                                   # http://localhost:3000
```

To turn on Google or Claude features, copy `.env.example` to `.env.local` and fill in only the keys you want.

## Development

| Command               | What it does                                                                          |
| --------------------- | ------------------------------------------------------------------------------------- |
| `npm run check`       | Typecheck, Biome lint and format check, and the full test suite: the same gate as CI. |
| `npm test`            | Vitest: 22 files, 133 tests.                                                          |
| `npm run bench`       | Graph engine benchmarks. Run after touching `src/core/graph`.                         |
| `npm run render:hero` | Regenerates the figure at the top of this page.                                       |
| `npm run db:generate` | New Drizzle migration after editing `src/server/db/schema.ts`.                        |

GitHub Actions runs typecheck, lint, tests and a production build on every pull request and on `main`.

## Stack

Next.js 15 (App Router) · React 19 · TypeScript (strict) · SQLite via better-sqlite3 and Drizzle ORM · Tailwind CSS 4 · Radix UI · react-force-graph · Recharts · Zod · Anthropic SDK · Vitest · Biome
