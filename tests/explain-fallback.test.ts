import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it, vi } from "vitest";
import { countryPacks, glossary } from "@/lib/content";
import { explainAvailable, fallbackEntries, requestExplanation } from "@/lib/words/explain";
import { UnknownWordPanel, type UnknownWordLabels } from "@/components/UnknownWord";
import en from "@/i18n/en.json";

const json = (status: number, body: unknown) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
const NOT_CONFIGURED = { error: { code: "NOT_CONFIGURED", message: "AI explanations are off in demo mode." } };

const labels: UnknownWordLabels = {
  notInList: en["words.notinlist"],
  ask: en["words.ask"],
  aiLabel: en["words.ai"],
  off: en["words.aioff"],
  offHint: en["words.aioff.d"],
  failed: en["words.aifail"],
  closest: en["words.fallback"],
  closestIn: (local) => `Closest in Ghana: ${local}`,
};

describe("explain route outcomes", () => {
  it("503 NOT_CONFIGURED means AI is off", async () => {
    const f = vi.fn(async () => json(503, NOT_CONFIGURED));
    expect(await requestExplanation("bordereau", "en", f)).toEqual({ kind: "off" });
    expect(f).toHaveBeenCalledWith("/api/explain", expect.objectContaining({ method: "POST" }));
  });
  it("200 with text is an explanation; other failures are errors", async () => {
    expect(await requestExplanation("x", "en", async () => json(200, { plain: "A form." }))).toEqual({ kind: "ok", text: "A form." });
    expect(await requestExplanation("x", "en", async () => json(429, { error: { code: "RATE_LIMITED" } }))).toEqual({ kind: "error" });
    expect(await requestExplanation("x", "en", async () => { throw new Error("offline"); })).toEqual({ kind: "error" });
  });
  it("skips the call when no AI is configured", () => {
    expect(explainAvailable({ aiConfigured: false })).toBe(false);
    expect(explainAvailable({ aiConfigured: true })).toBe(true);
  });
});

describe("glossary fallback", () => {
  it("is never empty, even for a word with no match", () => {
    expect(fallbackEntries("zzqqxx", glossary, countryPacks, "GH").length).toBe(3);
  });
  it("prefers words that share part of the query", () => {
    const ids = fallbackEntries("carte ameli perdue", glossary, countryPacks, "GH").map((e) => e.term.id);
    expect(ids).toContain("ameli");
  });
  it("adds the country equivalent when there is one", () => {
    const withEq = fallbackEntries("ameli", glossary, countryPacks, "GH").find((e) => e.term.id === "ameli");
    expect(withEq?.equivalent?.local).toBeTruthy();
  });
});

describe("unknown word panel", () => {
  it("renders the notice and glossary entries when the route returns 503", async () => {
    const outcome = await requestExplanation("bordereau", "en", async () => json(503, NOT_CONFIGURED));
    const entries = fallbackEntries("bordereau", glossary, countryPacks, "GH");
    const html = renderToStaticMarkup(
      createElement(UnknownWordPanel, { query: "bordereau", state: { phase: "done", outcome }, entries, labels, plainOf: (e) => e.term.plain.standard }),
    );
    expect(html).toContain('data-testid="ai-off"');
    expect(html).toContain("AI explanations are off in this demo.");
    expect(html).toContain('data-testid="glossary-fallback"');
    for (const e of entries) expect(html).toContain(e.term.fr.replace(/'/g, "&#x27;"));
    expect(html).toContain(entries[0].term.plain.standard.slice(0, 20).replace(/'/g, "&#x27;"));
  });
  it("shows the fallback on other errors too, with the error line instead of the demo notice", () => {
    const entries = fallbackEntries("bordereau", glossary, countryPacks, "GH");
    const html = renderToStaticMarkup(
      createElement(UnknownWordPanel, { query: "bordereau", state: { phase: "done", outcome: { kind: "error" } }, entries, labels, plainOf: (e) => e.term.plain.standard }),
    );
    expect(html).not.toContain('data-testid="ai-off"');
    expect(html).toContain('data-testid="glossary-fallback"');
  });
});
