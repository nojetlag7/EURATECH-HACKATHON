import { describe, expect, it } from "vitest";
import { evaluate } from "@/lib/engine/evaluate";
import { ruleMessages } from "@/lib/content";
import type { Extraction, Pack, Rule } from "@/lib/contracts";

const D = "2026-12-05";
const rule = (r: Partial<Rule> & Pick<Rule, "id" | "check" | "slot">): Rule => ({
  label: r.id, severity: "error", messageKey: "name.match", sourceUrl: "https://example.org", checkedOn: D,
  version: 1, jurisdiction: "FR", appliesTo: ["all"], ...r,
});
const pack = (rules: Rule[], slots = ["a", "b"]): Pack => ({
  id: "t", title: "t", stepId: "x",
  slots: slots.map((id) => ({ id, docType: "other", label: id, icon: "document" })),
  rules, notChecked: [], version: 1, jurisdiction: "FR", appliesTo: ["all"],
});
const ex = (fields: Record<string, [string | null, number]>, extra: Partial<Extraction> = {}): Extraction => ({
  docType: "other", fields: Object.fromEntries(Object.entries(fields).map(([k, [value, confidence]]) => [k, { value, confidence }])), unreadableFields: [], corrected: [], ungrounded: [], ...extra,
});
const verdict = (p: Pack, e: Record<string, Extraction>, today = D, filter?: string[]) =>
  Object.fromEntries(evaluate(p, {}, e, today, ruleMessages, filter).results.map((r) => [r.ruleId, r.verdict]));

describe("rule engine", () => {
  it("presence", () => {
    const p = pack([rule({ id: "P", check: "presence", slot: "a", field: "x" })], ["a"]);
    expect(verdict(p, { a: ex({ x: ["v", 0.9] }) }).P).toBe("GREEN");
    expect(verdict(p, { a: ex({ x: [null, 0.9] }) }).P).toBe("RED");
    // Not read is not the same as missing.
    expect(verdict(p, { a: ex({}, { unreadableFields: ["x"] }) }).P).toBe("GREY");
    expect(verdict(p, { a: ex({}, { aiUnavailable: true }) }).P).toBe("GREY");
  });
  it("notExpired, with and without validMonths", () => {
    const p = pack([rule({ id: "N", check: "notExpired", slot: "a", field: "d" }), rule({ id: "M", check: "notExpired", slot: "a", field: "i", params: { validMonths: 3 } })], ["a"]);
    expect(verdict(p, { a: ex({ d: ["2027-01-01", 0.9], i: ["2026-09-06", 0.9] }) })).toEqual({ N: "GREEN", M: "GREEN" });
    expect(verdict(p, { a: ex({ d: ["2026-12-04", 0.9], i: ["2026-09-04", 0.9] }) })).toEqual({ N: "RED", M: "RED" });
  });
  it("yearMatches rolls over on 1 September", () => {
    const p = pack([rule({ id: "Y", check: "yearMatches", slot: "a", field: "y" })], ["a"]);
    const e = { a: ex({ y: ["2025/2026", 0.9] }) };
    expect(verdict(p, e, "2026-08-31").Y).toBe("GREEN");
    expect(verdict(p, e, "2026-09-01").Y).toBe("RED");
  });
  it("fuzzyEquals: match, close, different, with evidence", () => {
    const p = pack([rule({ id: "F", check: "fuzzyEquals", slot: "a", field: "n", compareSlot: "b", compareField: "n" })]);
    expect(verdict(p, { a: ex({ n: ["Ama Example", 0.9] }), b: ex({ n: ["EXAMPLE AMA", 0.9] }) }).F).toBe("GREEN");
    expect(verdict(p, { a: ex({ n: ["Ama Exmple", 0.9] }), b: ex({ n: ["Ama Example", 0.9] }) }).F).toBe("AMBER");
    const r = evaluate(p, {}, { a: ex({ n: ["Kwame Example", 0.9] }), b: ex({ n: ["Kofi Mensah", 0.9] }) }, D, ruleMessages);
    expect(r.results[0].verdict).toBe("RED");
    expect(r.results[0].evidence[0].compareTo).toBe("Kofi Mensah");
  });
  it("currencyIs, languageIs, signed; warn failures are AMBER", () => {
    const p = pack([
      rule({ id: "C", check: "currencyIs", slot: "a", params: { currency: "EUR" }, severity: "warn" }),
      rule({ id: "L", check: "languageIs", slot: "a", params: { language: "fr" } }),
      rule({ id: "S", check: "signed", slot: "a" }),
    ], ["a"]);
    expect(verdict(p, { a: ex({ currency: ["GHS", 0.9], language: ["en", 0.9], signature_present: ["yes", 0.9] }) })).toEqual({ C: "AMBER", L: "RED", S: "GREEN" });
  });
  it("manualReview is always AMBER", () => {
    const p = pack([rule({ id: "R", check: "manualReview", slot: "a", severity: "warn" })], ["a"]);
    expect(verdict(p, { a: ex({}) }).R).toBe("AMBER");
  });
  it("low confidence or unreadable fields give GREY; a hand correction makes it readable", () => {
    const p = pack([rule({ id: "N", check: "notExpired", slot: "a", field: "d" })], ["a"]);
    expect(verdict(p, { a: ex({ d: ["2027-01-01", 0.59] }) }).N).toBe("GREY");
    expect(verdict(p, { a: ex({ d: ["2027-01-01", 0.9] }, { unreadableFields: ["d"] }) }).N).toBe("GREY");
    expect(verdict(p, { a: ex({ d: ["2027-01-01", 0.3] }, { corrected: ["d"] }) }).N).toBe("GREEN");
  });
  it("a missing slot gives RED", () => {
    const p = pack([rule({ id: "P", check: "presence", slot: "a", field: "x" })], ["a"]);
    expect(verdict(p, {})).toEqual({ "missing:a": "RED" });
  });
  it("slotFilter limits the slots checked", () => {
    const p = pack([rule({ id: "A", check: "presence", slot: "a", field: "x" }), rule({ id: "B", check: "presence", slot: "b", field: "x" })]);
    expect(verdict(p, { a: ex({ x: ["v", 0.9] }) }, D, ["a"])).toEqual({ A: "GREEN" });
  });
});
