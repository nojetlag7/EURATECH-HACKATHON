/** One function per check type. Each returns pass/fail/close/unreadable plus evidence. */
import type { Extraction, Evidence, Rule } from "../contracts";
import { academicYear, normaliseAcademicYear } from "./academicYear";
import { FUZZY_CLOSE, FUZZY_MATCH, similarity } from "./fuzzy";
import { addMonths } from "../journey/dates";

export const MIN_CONFIDENCE = 0.6;

export type CheckOutcome = { outcome: "pass" | "fail" | "close" | "unreadable" | "review"; evidence: Evidence[] };

const DEFAULT_FIELD: Partial<Record<Rule["check"], string>> = {
  currencyIs: "currency",
  languageIs: "language",
  signed: "signature_present",
};

export function readField(ex: Extraction, field: string): { value: string | null; readable: boolean } {
  const f = ex.fields[field];
  if (!f || ex.unreadableFields.includes(field)) return { value: f?.value ?? null, readable: false };
  // A field the person corrected by hand counts as readable.
  const readable = ex.corrected.includes(field) || (f.value !== null && f.value !== "" && f.confidence >= MIN_CONFIDENCE);
  return { value: f.value, readable };
}

function isYes(v: string | null): boolean {
  return !!v && /^(yes|true|oui|signed|1)$/i.test(v.trim());
}

export function runCheck(rule: Rule, ex: Extraction, compare: Extraction | undefined, today: string): CheckOutcome {
  if (rule.check === "manualReview") return { outcome: "review", evidence: [] };
  const field = rule.field ?? DEFAULT_FIELD[rule.check] ?? "";
  const { value, readable } = readField(ex, field);
  const ev: Evidence = { label: field.replace(/_/g, " "), value };

  if (rule.check === "presence") {
    // Missing because it could not be read (or the AI step did not run) is
    // "could not read", not "missing".
    if (value === null || value === "") return { outcome: ex.aiUnavailable || ex.unreadableFields.includes(field) ? "unreadable" : "fail", evidence: [ev] };
    return readable ? { outcome: "pass", evidence: [ev] } : { outcome: "unreadable", evidence: [ev] };
  }
  if (!readable) return { outcome: "unreadable", evidence: [ev] };
  const v = value as string;

  switch (rule.check) {
    case "notExpired": {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(v)) return { outcome: "unreadable", evidence: [ev] };
      const limit = rule.params?.validMonths ? addMonths(v, rule.params.validMonths) : v;
      return { outcome: limit >= today ? "pass" : "fail", evidence: [{ ...ev, compareLabel: "today", compareTo: today }] };
    }
    case "yearMatches": {
      const current = academicYear(today);
      const got = normaliseAcademicYear(v);
      if (!got) return { outcome: "unreadable", evidence: [ev] };
      return { outcome: got === current ? "pass" : "fail", evidence: [{ ...ev, value: got, compareLabel: "this academic year", compareTo: current }] };
    }
    case "fuzzyEquals": {
      if (!compare) return { outcome: "unreadable", evidence: [ev] };
      const other = readField(compare, rule.compareField ?? field);
      if (!other.readable) return { outcome: "unreadable", evidence: [ev, { label: (rule.compareField ?? field).replace(/_/g, " "), value: other.value }] };
      const score = similarity(v, other.value as string);
      const evidence = [{ ...ev, compareLabel: `${rule.compareSlot} ${(rule.compareField ?? field).replace(/_/g, " ")}`, compareTo: other.value, score: Math.round(score * 100) / 100 }];
      if (score >= FUZZY_MATCH) return { outcome: "pass", evidence };
      if (score >= FUZZY_CLOSE) return { outcome: "close", evidence };
      return { outcome: "fail", evidence };
    }
    case "currencyIs":
      return { outcome: v.trim().toUpperCase() === (rule.params?.currency ?? "EUR").toUpperCase() ? "pass" : "fail", evidence: [ev] };
    case "languageIs":
      return { outcome: v.trim().toLowerCase().startsWith((rule.params?.language ?? "fr").toLowerCase()) ? "pass" : "fail", evidence: [ev] };
    case "signed":
      return { outcome: isYes(v) ? "pass" : "fail", evidence: [ev] };
    default:
      return { outcome: "unreadable", evidence: [ev] };
  }
}
