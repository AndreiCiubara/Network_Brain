# 1. Layered source tree with enforced boundaries

Status: accepted, December 2026

## Context

The app grew phase by phase in three top-level folders (`app/`, `components/`, `lib/`). `lib/` mixed pure scoring code, the database, Google OAuth and the Claude client, and client components imported from it freely. A client component could pull a server-only module into the browser bundle, and nothing would flag it until the build broke or, worse, until it didn't.

## Decision

Move everything under `src/` in four layers: `core` (pure), `server` (side effects), `components` (UI) and `app` (routes), with imports through the `@/` alias. Enforce the dependency rules with `src/architecture.test.ts`, which reads every import and fails on a violation.

## Consequences

- `src/core` runs anywhere: in Vitest without mocks, in the browser, and in Node scripts such as the benchmarks and the README renderer.
- Boundary violations fail CI with a message naming the file and import.
- The move touched 93 files in one mechanical commit, with history kept by `git mv`.
