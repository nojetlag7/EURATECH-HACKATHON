/**
 * How well a document was read. Pure code, no model: it decides whether the
 * text is good enough to hand to the AI, and which pages could not be read.
 */

export type ReadMethod = "pdf-text" | "ocr";

export type PageText = {
  page: number;
  text: string;
  /** 0..1. Text-layer PDF pages are 1: the text is the document's own. */
  confidence: number;
  method: ReadMethod;
};

/** Below this, a page counts as not read. */
export const MIN_PAGE_CONFIDENCE = 0.5;
/** A page needs at least this many letters or digits to count as read. */
export const MIN_PAGE_CHARS = 12;
/** A text-layer PDF page with fewer letters than this is treated as scanned and sent to OCR. */
export const MIN_TEXT_LAYER_CHARS = 40;

function isLetterOrDigit(ch: string): boolean {
  return ch.toLowerCase() !== ch.toUpperCase() || (ch >= "0" && ch <= "9");
}

export function letterCount(text: string): number {
  let n = 0;
  for (const ch of text) if (isLetterOrDigit(ch)) n++;
  return n;
}

export function pageReadable(p: PageText): boolean {
  return letterCount(p.text) >= MIN_PAGE_CHARS && p.confidence >= MIN_PAGE_CONFIDENCE;
}

export type ReadingQuality = {
  status: "ok" | "partial" | "unreadable";
  /** Mean confidence over the pages that were read, weighted by length. 0..1 */
  ocrConfidence: number;
  unreadablePages: number[];
  method: ReadMethod | "mixed";
};

export function judgeReading(pages: PageText[]): ReadingQuality {
  const unreadablePages = pages.filter((p) => !pageReadable(p)).map((p) => p.page);
  const read = pages.filter(pageReadable);
  let weight = 0;
  let sum = 0;
  for (const p of read) {
    const w = Math.max(1, letterCount(p.text));
    weight += w;
    sum += w * p.confidence;
  }
  const methods = new Set(pages.map((p) => p.method));
  return {
    status: read.length === 0 ? "unreadable" : unreadablePages.length ? "partial" : "ok",
    ocrConfidence: weight ? Math.round((sum / weight) * 100) / 100 : 0,
    unreadablePages,
    method: methods.size > 1 ? "mixed" : (pages[0]?.method ?? "ocr"),
  };
}

/** The text handed to the AI: readable pages only, each marked, capped in size. */
export function textForAi(pages: PageText[], max = 24_000): string {
  const parts: string[] = [];
  for (const p of pages) if (pageReadable(p)) parts.push(`--- page ${p.page} ---\n${p.text.trim()}`);
  const all = parts.join("\n\n");
  return all.length > max ? all.slice(0, max) : all;
}
