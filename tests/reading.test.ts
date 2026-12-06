import { describe, expect, it } from "vitest";
import { checkFile, sniff, MAX_FILE_BYTES } from "@/lib/ocr/filetype";
import { judgeReading, textForAi, pageReadable, type PageText } from "@/lib/ocr/quality";
import { valueInText, ungroundedFields, dateForms, plainValue } from "@/lib/ocr/grounding";
import { thinks } from "@/lib/ai/models";
import { groundLetter, sentenceInText } from "@/lib/letter/analyze";
import type { LetterAnalysis } from "@/lib/contracts";

const bytes = (...b: number[]) => new Uint8Array(b);
const ascii = (s: string) => new TextEncoder().encode(s);

describe("file type by first bytes", () => {
  it("knows PDF, JPEG and PNG", () => {
    expect(sniff(ascii("%PDF-1.7\n..."))).toBe("pdf");
    expect(sniff(bytes(0xff, 0xd8, 0xff, 0xe0, 0, 0))).toBe("jpeg");
    expect(sniff(bytes(0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0))).toBe("png");
  });
  it("ignores the file name: a renamed text file is refused", () => {
    expect(checkFile(ascii("hello, this is not a picture"))).toEqual({ ok: false, code: "UNSUPPORTED" });
  });
  it("accepts SVG only for the fictional samples", () => {
    const svg = ascii('<?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg"></svg>');
    expect(checkFile(svg)).toEqual({ ok: false, code: "UNSUPPORTED" });
    expect(checkFile(svg, { allowSvg: true })).toEqual({ ok: true, kind: "svg" });
  });
  it("refuses empty and oversized files", () => {
    expect(checkFile(new Uint8Array(0))).toEqual({ ok: false, code: "EMPTY" });
    const big = new Uint8Array(MAX_FILE_BYTES + 1);
    big.set(ascii("%PDF-"));
    expect(checkFile(big)).toEqual({ ok: false, code: "TOO_LARGE" });
  });
});

const page = (n: number, text: string, confidence: number, method: PageText["method"] = "ocr"): PageText => ({ page: n, text, confidence, method });

describe("reading quality", () => {
  it("a clear page is read", () => {
    const r = judgeReading([page(1, "CERTIFICAT DE SCOLARITE Universite de Lille 2026", 0.91)]);
    expect(r.status).toBe("ok");
    expect(r.ocrConfidence).toBe(0.91);
    expect(r.unreadablePages).toEqual([]);
  });
  it("a blurred page is reported, never filled in", () => {
    const r = judgeReading([page(1, "Nom: MARTIN Prenom: Lea ne le 1999", 0.88), page(2, "~ .. ,", 0.2)]);
    expect(r.status).toBe("partial");
    expect(r.unreadablePages).toEqual([2]);
    expect(textForAi([page(1, "Nom: MARTIN Prenom: Lea ne le 1999", 0.88), page(2, "~ .. ,", 0.2)])).not.toContain("page 2");
  });
  it("nothing readable means unreadable", () => {
    expect(judgeReading([page(1, "", 0)]).status).toBe("unreadable");
    expect(pageReadable(page(1, "a b c", 0.95))).toBe(false);
  });
  it("text-layer and OCR pages together are mixed", () => {
    const r = judgeReading([page(1, "Attestation d'hebergement signee", 1, "pdf-text"), page(2, "Piece jointe: copie passeport", 0.8)]);
    expect(r.method).toBe("mixed");
  });
  it("the text for the AI is capped", () => {
    expect(textForAi([page(1, "x".repeat(50_000), 1, "pdf-text")], 1000)).toHaveLength(1000);
  });
});

describe("grounding: the AI's values must be in the text", () => {
  const text = "REPUBLIQUE FRANCAISE  Nom / Surname: DUPONT  Prenoms: Amina Lea  Date de naissance: 14 03 1998  Expire le 1er janvier 2031";
  it("finds names, allowing one OCR slip in long words", () => {
    expect(valueInText("surname", "DUPONT", text)).toBe(true);
    expect(valueInText("given_names", "Amina Léa", text)).toBe(true);
    expect(valueInText("surname", "DUPOMT", text)).toBe(true); // 6 letters, one slip
    expect(valueInText("surname", "SMITH", text)).toBe(false);
  });
  it("finds dates in the forms they are printed", () => {
    expect(valueInText("date_of_birth", "1998-03-14", text)).toBe(true);
    expect(valueInText("expiry_date", "2031-01-01", text)).toBe(true);
    expect(valueInText("expiry_date", "2032-01-01", text)).toBe(false);
    expect(dateForms("2026-09-05").some((f) => f.join(" ") === "5 septembre 2026")).toBe(true);
  });
  it("reads HTML entities in AI values as letters", () => {
    expect(plainValue("Universit&eacute; Fictive de Lille")).toBe("Université Fictive de Lille");
    expect(valueInText("institution", plainValue("Universit&eacute; de Lille"), "Université de Lille")).toBe(true);
  });
  it("lists the fields that are not in the text", () => {
    expect(
      ungroundedFields({ surname: { value: "DUPONT" }, nationality: { value: "Canadian" }, signature_present: { value: "yes" }, empty: { value: null } }, text),
    ).toEqual(["nationality"]);
  });
});

describe("letters: dates stay only when their sentence is in the letter", () => {
  const text = "Vous devez vous presenter a l'OFII le 12 octobre 2026 a 9h30 muni de votre passeport.";
  const a: LetterAnalysis = {
    sender: "OFII",
    letterType: "Convocation",
    summary: "s",
    actions: [],
    requestedDocuments: [],
    containsLegalDecision: false,
    extractedText: "something the model wrote",
    dates: [
      { date: "2026-10-12", label: "Appointment", sourceSentence: "Vous devez vous présenter à l'OFII le 12 octobre 2026" },
      { date: "2026-11-30", label: "Invented", sourceSentence: "Envoyez votre dossier avant le 30 novembre 2026" },
    ],
  };
  it("keeps a date whose sentence is there and drops one that is not", () => {
    const g = groundLetter(a, text);
    expect(g.dates.map((d) => d.label)).toEqual(["Appointment"]);
    expect(g.extractedText).toBe(text);
  });
  it("matches sentences on words, not punctuation or accents", () => {
    expect(sentenceInText("vous présenter à l'OFII", text)).toBe(true);
    expect(sentenceInText("", text)).toBe(false);
  });
});

describe("AI thinking level", () => {
  it("is set only for Gemini 3 and later", () => {
    expect(thinks("gemini-3.5-flash-lite")).toBe(true);
    expect(thinks("gemini-2.5-flash")).toBe(false);
    expect(thinks("other-model")).toBe(false);
  });
});
