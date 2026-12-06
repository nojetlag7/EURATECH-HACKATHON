import { readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import en from "@/i18n/en.json";
import fr from "@/i18n/fr.json";
import { facts, glossary, playbooks } from "@/lib/content";
import { countryDocs } from "@/lib/countryDocs";
import { COUNTRY_CODES } from "@/lib/countries";
import { IssueDoc, IssueKind, IssueReason, Phase } from "@/lib/contracts";
import { resolveText } from "@/lib/facts";

const root = path.resolve(__dirname, "..");
const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
const placeholders = (s: string) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();

function sourceFiles(dir: string): string[] {
  return readdirSync(dir).flatMap((n) => {
    const p = path.join(dir, n);
    if (n === "node_modules" || n === "generated" || n.startsWith(".")) return [];
    return statSync(p).isDirectory() ? sourceFiles(p) : /\.tsx?$/.test(n) ? [p] : [];
  });
}

describe("interface strings", () => {
  const enKeys = Object.keys(en);
  const frMap = fr as Record<string, string>;
  it("French has every English key, and no extra ones", () => {
    expect(enKeys.filter((k) => !(k in frMap))).toEqual([]);
    expect(Object.keys(fr).filter((k) => !(k in en))).toEqual([]);
  });
  it("no empty strings, same placeholders in both languages", () => {
    for (const k of enKeys) {
      const e = (en as Record<string, string>)[k];
      expect(e.trim(), k).not.toBe("");
      expect(frMap[k].trim(), k).not.toBe("");
      expect(placeholders(frMap[k]), k).toEqual(placeholders(e));
    }
  });
  it("every literal key used in code exists", () => {
    const files = [...sourceFiles(path.join(root, "src")), ...sourceFiles(path.join(root, "app"))];
    const missing: string[] = [];
    for (const f of files) {
      const src = readFileSync(f, "utf8");
      for (const m of src.matchAll(/\bt\(\s*"([a-zA-Z][\w.]*)"/g)) if (!(m[1] in en)) missing.push(`${path.relative(root, f)}: ${m[1]}`);
    }
    expect(missing).toEqual([]);
  });
  it("keys built from enums exist", () => {
    const built = [
      ...IssueKind.options.map((k) => `kind.${k}`),
      ...IssueDoc.options.map((k) => `doc.${k}`),
      ...IssueReason.options.map((k) => `reason.${k}`),
      ...Phase.options.map((k) => `phase.${k}`),
    ];
    expect(built.filter((k) => !(k in en))).toEqual([]);
  });
});

describe("recovery playbooks", () => {
  const factIds = new Set(facts.map((f) => f.id));
  const termIds = new Set(glossary.map((t) => t.id));
  it("every kind of problem has a playbook", () => {
    for (const k of IssueKind.options) expect(playbooks.some((p) => p.kind === k), k).toBe(true);
  });
  it("facts and words they cite exist", () => {
    for (const p of playbooks)
      for (const s of p.steps) {
        for (const f of s.facts) expect(factIds.has(f), `${p.id}/${s.key}: ${f}`).toBe(true);
        for (const w of s.words) expect(termIds.has(w), `${p.id}/${s.key}: ${w}`).toBe(true);
      }
  });
  it("step keys are unique within a playbook", () => {
    for (const p of playbooks) expect(new Set(p.steps.map((s) => s.key)).size, p.id).toBe(p.steps.length);
  });
  it.each(playbooks.flatMap((p) => p.steps.map((s) => [`${p.id}/${s.key}`, s] as const)))("%s: guided title <= 8 words, title+why <= 40 words", (_, s) => {
    const title = resolveText(s.title.guided);
    expect(words(title)).toBeLessThanOrEqual(8);
    expect(words(title) + words(resolveText(s.why.guided))).toBeLessThanOrEqual(40);
    expect(s.how.guided.length).toBeLessThanOrEqual(3);
  });
  it("no amount or date typed into playbook copy", () => {
    const text = JSON.stringify(playbooks);
    expect(text).not.toMatch(/€|\beuros?\b|(?<!\d)\d+\s?(?:days?|jours?|weeks?|semaines?|months?|mois)\b/i);
  });
});

describe("country document rules", () => {
  it("uses real two-letter codes", () => {
    for (const code of Object.keys(countryDocs.countries)) expect(COUNTRY_CODES, code).toContain(code);
  });
  it("lists the languages each country issues in", () => {
    for (const [code, r] of Object.entries(countryDocs.countries)) expect(r.civilDocLanguages.length, code).toBeGreaterThan(0);
  });
});

describe("facts", () => {
  it("every fact has a source, a date and a confidence", () => {
    for (const f of facts) {
      expect(f.sourceUrl, f.id).toMatch(/^https:\/\//);
      expect(f.sourceDate ?? f.checkedOn, f.id).toBeTruthy();
      expect(f.confidence, f.id).toBeTruthy();
    }
  });
});
