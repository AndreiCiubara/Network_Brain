/**
 * Dependency rules between layers, checked on every test run:
 *
 *   app ──▶ components ──▶ lib/utils
 *    │          │
 *    ▼          ▼ (types only)
 *  server ───▶ core            core imports nothing but core and a few pure libraries
 */
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

const SRC = path.join(import.meta.dirname);

interface Import {
  file: string;
  spec: string;
  typeOnly: boolean;
}

function files(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const p = path.join(dir, d.name);
    return d.isDirectory() ? files(p) : /\.tsx?$/.test(d.name) && !/\.test\.tsx?$/.test(d.name) ? [p] : [];
  });
}

function imports(file: string): Import[] {
  const text = readFileSync(file, "utf8");
  const out: Import[] = [];
  const rel = path.relative(SRC, file);
  for (const m of text.matchAll(/(?:^|\n)\s*(import|export)\s+([\s\S]*?)\s+from\s+["']([^"']+)["']/g)) {
    const clause = m[2].trim();
    const named = clause.match(/^\{([\s\S]*)\}$/);
    const typeOnly =
      clause.startsWith("type ") ||
      (named?.[1].split(",").every((s) => s.trim() === "" || s.trim().startsWith("type ")) ?? false);
    out.push({ file: rel, spec: m[3], typeOnly });
  }
  for (const m of text.matchAll(/import\(\s*["']([^"']+)["']\s*\)/g))
    out.push({ file: rel, spec: m[1], typeOnly: false });
  return out;
}

const all = files(SRC).flatMap(imports);
const inLayer = (layer: string) => all.filter((i) => i.file.startsWith(`${layer}${path.sep}`));
const describeViolations = (list: Import[]) => list.map((i) => `${i.file} → ${i.spec}`);

describe("architecture", () => {
  it("keeps core pure: no framework, database, I/O or upward imports", () => {
    const allowed = /^(@\/core\/|\.{1,2}\/|papaparse$|zod$)/;
    expect(describeViolations(inLayer("core").filter((i) => !allowed.test(i.spec)))).toEqual([]);
  });

  it("keeps the server layer free of UI code", () => {
    const forbidden = /^(@\/components\/|@\/app\/|react$|react-dom$|next\/)/;
    expect(describeViolations(inLayer("server").filter((i) => forbidden.test(i.spec)))).toEqual([]);
  });

  it("lets client components see server modules only through types", () => {
    const clientFiles = new Set(
      files(SRC)
        .filter((f) => /^\s*["']use client["']/.test(readFileSync(f, "utf8")))
        .map((f) => path.relative(SRC, f)),
    );
    expect(clientFiles.size).toBeGreaterThan(10);
    const leaks = all.filter((i) => clientFiles.has(i.file) && i.spec.startsWith("@/server/") && !i.typeOnly);
    expect(describeViolations(leaks)).toEqual([]);
  });

  it("never imports across the old flat layout", () => {
    expect(describeViolations(all.filter((i) => /^@\/(lib\/(?!utils$))/.test(i.spec)))).toEqual([]);
  });
});
