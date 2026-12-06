import { describe, expect, it } from "vitest";
import { classify, usesSearch } from "@/lib/assistant/classify";
import { checkGeneral, labelFor, orderSources, isOfficial, sentences } from "@/lib/assistant/general";

describe("questions are sorted by code into seven kinds", () => {
  it.each([
    ["What is Revolut?", false, "general"],
    ["How do I write a polite email to my landlord?", false, "general"],
    ["What does 'bisou' mean?", false, "general"],
    ["How much does a Navigo pass cost today?", false, "current"],
    ["Is the prefecture open on Saturday?", false, "current"],
    ["What is the CAF?", true, "admin"],
    ["How do I get a carte vitale?", false, "admin"],
    ["What should I do next?", true, "plan"],
    ["I have opened my bank account", true, "change"],
    ["Are my documents ready for the renewal?", true, "document"],
    ["Where is the nearest France Services near me?", true, "nearby"],
  ] as const)("%s -> %s", (q, found, kind) => {
    expect(classify(q, found)).toBe(kind);
  });
  it("general, current and unknown admin questions use live search; the list answers the rest", () => {
    expect(usesSearch("general", false)).toBe(true);
    expect(usesSearch("current", true)).toBe(true);
    expect(usesSearch("admin", false)).toBe(true);
    expect(usesSearch("admin", true)).toBe(false);
    expect(usesSearch("plan", true)).toBe(false);
  });
});

const src = (title: string, url = `https://vertexaisearch.cloud.google.com/grounding-api-redirect/${title}`) => ({ title, url });

describe("general answers: figures need a returned source", () => {
  it("keeps a figure the search backs and drops one it does not", () => {
    const text = "Revolut is a digital bank. A Standard plan costs 0 euros a month. Premium costs 9.99 euros. You can open it from your phone.";
    const r = checkGeneral(text, [{ text: "A Standard plan costs 0 euros a month.", sources: [0] }], [src("revolut.com")]);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.text).toContain("0 euros a month");
    expect(r.text).not.toContain("9.99");
    expect(r.text).toContain("from your phone");
    expect(r.removed).toBe(1);
  });
  it("with no sources at all, every sentence with a figure goes", () => {
    const r = checkGeneral("The fee is 225 euros. Ask the prefecture.", [], []);
    expect(r.ok && r.text).toBe("Ask the prefecture.");
  });
  it("a support that points at no returned source does not count", () => {
    const r = checkGeneral("The fee is 225 euros. Ask the prefecture.", [{ text: "The fee is 225 euros.", sources: [3] }], [src("a.fr")]);
    expect(r.ok && r.text).toBe("Ask the prefecture.");
  });
  it("links written in the text are removed; sources are shown apart", () => {
    const r = checkGeneral("See https://example.com/page for more. Ask your bank.", [], []);
    expect(r.ok && r.text).not.toContain("example.com");
  });
  it("refuses a decision about the person's case and banned words", () => {
    expect(checkGeneral("You are eligible for the APL.", [], []).ok).toBe(false);
    expect(checkGeneral("Your file is compliant.", [], []).ok).toBe(false);
  });
  it("numbered list items are not mistaken for figures", () => {
    const r = checkGeneral("1. Open the app.\n2. Add your ID.", [], []);
    expect(r.ok && r.text).toContain("Open the app");
    expect(sentences("Hello. World.")).toEqual(["Hello.", " World."]);
  });
});

describe("labels and sources", () => {
  it("an official French site makes the label 'From official sources'", () => {
    expect(labelFor([src("revolut.com"), src("service-public.fr")])).toBe("official");
    expect(labelFor([src("revolut.com")])).toBe("general");
    expect(labelFor([])).toBe("general");
    expect(isOfficial(src("www.prefectures-regions.gouv.fr"))).toBe(true);
    expect(isOfficial(src("gouv.fr.example.com"))).toBe(false);
  });
  it("official sources come first, without repeats", () => {
    const a = src("wikipedia.org");
    expect(orderSources([a, src("caf.fr"), a]).map((s) => s.title)).toEqual(["caf.fr", "wikipedia.org"]);
  });
});
