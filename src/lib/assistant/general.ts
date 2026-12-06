/**
 * Checks for answers written by the AI with live search. The code decides:
 * - links shown are only those the search returned (never a URL from the text);
 * - a sentence with a figure (an amount, a fee, a date, a number) stays only
 *   when the search says a returned source backs that sentence;
 * - no banned word, no red-flag term, no decision about the person's case,
 *   no link written in the text;
 * - the label says where the answer comes from.
 * Pure and client-safe.
 */
import { z } from "zod";
import { findBanned } from "../safety/copyLint";
import { scanRedFlags } from "../safety/redflags";

export type SourceLabel = "official" | "general";

export const WebSource = z.object({ title: z.string().max(200), url: z.string().url().max(2000) });
export type WebSource = z.infer<typeof WebSource>;

/** A span of the answer and the sources the search says back it. */
export type Support = { text: string; sources: number[] };

/** Sites run by the French State or its public bodies. */
const OFFICIAL = [
  "gouv.fr", "service-public.fr", "ameli.fr", "caf.fr", "urssaf.fr", "france-travail.fr", "legifrance.gouv.fr", "ofii.fr",
  "campusfrance.org", "etudiant.gouv.fr", "messervices.etudiant.gouv.fr", "francetravail.fr", "info-retraite.fr", "lassuranceretraite.fr",
  "europa.eu", "banque-france.fr", "economie.gouv.fr", "impots.gouv.fr",
];

/** The host a source points at. Search results carry the site name as the title. */
export function hostOf(s: WebSource): string {
  const t = s.title.trim().toLowerCase();
  if (t && !t.includes(" ") && t.includes(".")) return t.replace(/^www\./, "");
  try {
    return new URL(s.url).hostname.replace(/^www\./, "");
  } catch {
    return "";
  }
}

export function isOfficial(s: WebSource): boolean {
  const h = hostOf(s);
  return OFFICIAL.some((d) => h === d || h.endsWith(`.${d}`));
}

export function labelFor(sources: WebSource[]): SourceLabel {
  return sources.some(isOfficial) ? "official" : "general";
}

/** Official sources first, then the rest, without repeats. At most 6. */
export function orderSources(sources: WebSource[]): WebSource[] {
  const seen = new Set<string>();
  const out: WebSource[] = [];
  for (const s of [...sources.filter(isOfficial), ...sources.filter((x) => !isOfficial(x))]) {
    const key = hostOf(s) + s.url;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(s);
  }
  return out.slice(0, 6);
}

const hasDigit = (s: string) => {
  for (const ch of s) if (ch >= "0" && ch <= "9") return true;
  return false;
};

/** Split into sentences and list items, keeping the separators. */
export function sentences(text: string): string[] {
  const out: string[] = [];
  let cur = "";
  for (let i = 0; i < text.length; i++) {
    const ch = text[i];
    cur += ch;
    const next = text[i + 1];
    const end = ch === "\n" || ((ch === "." || ch === "!" || ch === "?") && (next === undefined || next === " " || next === "\n"));
    // A full stop between digits or right after one ("1. ", "3.5") is not an end.
    const prev = text[i - 1];
    if (end && !(ch === "." && prev !== undefined && prev >= "0" && prev <= "9" && cur.trim().length <= 4)) {
      out.push(cur);
      cur = "";
    }
  }
  if (cur) out.push(cur);
  return out;
}

const DECISIONS = [
  /\byou (?:are|will be|would be) (?:eligible|accepted|entitled|granted)\b/i,
  /\byour (?:application|request|file) will be (?:accepted|granted|refused)\b/i,
  /\bvous (?:êtes|etes|serez) (?:éligible|eligible|accepté|accepte|admis)\b/i,
  /\bvotre (?:demande|dossier) sera (?:acceptée?|refusée?)\b/i,
];

export type GeneralCheck = { ok: true; text: string; removed: number } | { ok: false; reason: string };

/**
 * Keeps a figure only where a returned source backs the sentence. With no
 * sources at all (a general explanation), every sentence with a figure goes.
 */
export function checkGeneral(text: string, supports: Support[], sources: WebSource[]): GeneralCheck {
  const raw = text.trim();
  if (!raw) return { ok: false, reason: "empty" };
  if (/https?:\/\/|www\./i.test(raw)) {
    // Links come only from the search results, shown apart.
    text = raw.replace(/\(?https?:\/\/\S+/gi, "").replace(/\bwww\.\S+/gi, "");
  }
  const backed = supports.filter((s) => s.sources.some((i) => i >= 0 && i < sources.length)).map((s) => s.text.trim()).filter(Boolean);
  let removed = 0;
  const kept = sentences(text).filter((s) => {
    if (!hasDigit(s)) return true;
    const core = s.trim().replace(/^[-*\d.)\s]+/, "").trim();
    if (!core || !hasDigit(core)) return true; // a list number alone
    const ok = backed.some((b) => b.includes(core.slice(0, Math.min(core.length, 60))) || core.includes(b));
    if (!ok) removed++;
    return ok;
  });
  const out = kept.join("").replace(/\n{3,}/g, "\n\n").trim();
  if (!out) return { ok: false, reason: "nothing left after removing unsourced figures" };
  if (findBanned(out).length) return { ok: false, reason: "banned word" };
  if (scanRedFlags(out).length) return { ok: false, reason: "red-flag term" };
  if (DECISIONS.some((r) => r.test(out))) return { ok: false, reason: "decision about the case" };
  return { ok: true, text: out, removed };
}
