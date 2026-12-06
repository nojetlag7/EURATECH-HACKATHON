/**
 * Deterministic red-flag scan (Seed D1). Matches case-insensitively on
 * accent-stripped text. Any hit stops drafting and shows the hand-off block.
 */
import { stripAccents } from "../engine/fuzzy";

export const RED_FLAG_TERMS = [
  "OQTF",
  "obligation de quitter le territoire",
  "refus de sejour",
  "refus de renouvellement",
  "retrait de titre",
  "delai de recours",
  "recours gracieux",
  "recours contentieux",
  "tribunal administratif",
  "cour nationale du droit d'asile",
  "CNDA",
  "audition libre",
  "garde a vue",
  "mise en demeure",
  "huissier",
  "commandement de payer",
  "assignation",
  "interdiction de retour",
  "interdiction du territoire",
  "assignation a residence",
  "retention administrative",
  "centre de retention",
  "transfert Dublin",
  "reglement Dublin",
  "decision de transfert",
  "fraude",
  "faux documents",
] as const;

/** "convocation" is a red flag only when the sender is one of these. */
export const CONVOCATION_SENDERS = ["police", "gendarmerie", "parquet", "tribunal"];

export function normalise(s: string): string {
  return stripAccents(s).toLowerCase().replace(/[’`]/g, "'").replace(/\s+/g, " ");
}

function isWordChar(ch: string | undefined): boolean {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return (c >= 48 && c <= 57) || (c >= 97 && c <= 122);
}

/** Whole-term match. The character before and after must be missing or not a letter or digit. */
function contains(haystack: string, term: string): boolean {
  const t = normalise(term);
  if (!t) return false;
  let from = 0;
  while (from <= haystack.length - t.length) {
    const i = haystack.indexOf(t, from);
    if (i < 0) return false;
    const before = i === 0 ? undefined : haystack[i - 1];
    const after = haystack[i + t.length];
    if (!isWordChar(before) && !isWordChar(after)) return true;
    from = i + 1;
  }
  return false;
}

export function scanRedFlags(text: string, sender = ""): string[] {
  const hay = normalise(text);
  const hits: string[] = RED_FLAG_TERMS.filter((t) => contains(hay, t));
  const who = normalise(sender + " " + text.slice(0, 200));
  if (contains(hay, "convocation") && CONVOCATION_SENDERS.some((s) => contains(who, s))) hits.push("convocation");
  return [...new Set(hits)];
}
