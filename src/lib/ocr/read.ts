"use client";
/**
 * Reads a document in the browser:
 *  1. checks the file by its first bytes (PDF, JPG/JPEG, PNG; SVG for samples only),
 *  2. PDFs: takes the embedded text of each page when it has some,
 *  3. scanned pages and photos: draws them and runs OCR (French and English),
 *  4. judges how well each page was read.
 * Nothing is sent anywhere by this module. Nothing is invented: a page that
 * could not be read is reported as such.
 */
import { checkFile, MAX_PAGES, type FileKind } from "./filetype";
import { ocrEngine } from "./engine";
import { judgeReading, letterCount, MIN_TEXT_LAYER_CHARS, type PageText, type ReadingQuality } from "./quality";

export type ReadStage = "checking" | "pdf" | "ocr" | "done";
export type ReadProgress = (p: { stage: ReadStage; page: number; pages: number; progress: number }) => void;

export type Reading = ReadingQuality & {
  kind: FileKind;
  pages: PageText[];
  pageCount: number;
  /** Pages beyond MAX_PAGES that were not read. */
  skippedPages: number;
  engine: string;
  ms: number;
};

export class ReadError extends Error {
  constructor(
    public code: "UNSUPPORTED" | "TOO_LARGE" | "EMPTY" | "UNREADABLE" | "PDF_LOCKED" | "FAILED",
    message: string,
  ) {
    super(message);
  }
}

const MAX_SIDE = 2400;

function canvasFor(w: number, h: number): HTMLCanvasElement {
  const scale = Math.min(1, MAX_SIDE / Math.max(w, h));
  const c = document.createElement("canvas");
  c.width = Math.max(1, Math.round(w * scale));
  c.height = Math.max(1, Math.round(h * scale));
  return c;
}

async function imageToCanvas(bytes: Uint8Array, kind: FileKind): Promise<HTMLCanvasElement> {
  const type = kind === "png" ? "image/png" : kind === "svg" ? "image/svg+xml" : "image/jpeg";
  const blob = new Blob([bytes as BlobPart], { type });
  if (kind === "svg") {
    // SVG samples: draw at twice their size so small print is legible to OCR.
    const url = URL.createObjectURL(blob);
    try {
      const img = new Image();
      img.decoding = "async";
      img.src = url;
      await img.decode();
      const w = (img.naturalWidth || 800) * 2;
      const h = (img.naturalHeight || 1100) * 2;
      const c = canvasFor(w, h);
      const ctx = c.getContext("2d")!;
      ctx.fillStyle = "#fff";
      ctx.fillRect(0, 0, c.width, c.height);
      ctx.drawImage(img, 0, 0, c.width, c.height);
      return c;
    } finally {
      URL.revokeObjectURL(url);
    }
  }
  const bmp = await createImageBitmap(blob, { imageOrientation: "from-image" });
  const c = canvasFor(bmp.width, bmp.height);
  c.getContext("2d")!.drawImage(bmp, 0, 0, c.width, c.height);
  bmp.close();
  return c;
}

type PdfJs = typeof import("pdfjs-dist");
let pdfjsLoad: Promise<PdfJs> | null = null;
function pdfjs(): Promise<PdfJs> {
  pdfjsLoad ??= import("pdfjs-dist").then((m) => {
    m.GlobalWorkerOptions.workerSrc = "/ocr/pdf.worker.min.mjs";
    return m;
  });
  return pdfjsLoad;
}

async function readPdf(bytes: Uint8Array, onProgress?: ReadProgress): Promise<{ pages: PageText[]; pageCount: number }> {
  const lib = await pdfjs();
  const task = lib.getDocument({ data: bytes.slice(), useSystemFonts: false, enableXfa: false, standardFontDataUrl: "/ocr/standard_fonts/" });
  let doc;
  try {
    doc = await task.promise;
  } catch (e) {
    const name = (e as { name?: string })?.name;
    if (name === "PasswordException") throw new ReadError("PDF_LOCKED", "This PDF is protected by a password. Save a copy without a password, or take a photo of it.");
    throw new ReadError("FAILED", "This PDF could not be opened. It may be damaged. Try another copy or a photo.");
  }
  const pageCount = doc.numPages;
  const n = Math.min(pageCount, MAX_PAGES);
  const pages: PageText[] = [];
  try {
    for (let i = 1; i <= n; i++) {
      onProgress?.({ stage: "pdf", page: i, pages: n, progress: 0 });
      const page = await doc.getPage(i);
      const content = await page.getTextContent();
      let text = "";
      for (const item of content.items) {
        if ("str" in item) text += item.str + (item.hasEOL ? "\n" : " ");
      }
      if (letterCount(text) >= MIN_TEXT_LAYER_CHARS) {
        pages.push({ page: i, text, confidence: 1, method: "pdf-text" });
        continue;
      }
      // Scanned page: draw it and read it with OCR.
      const base = page.getViewport({ scale: 1 });
      const scale = Math.min(2.5, MAX_SIDE / Math.max(base.width, base.height));
      const viewport = page.getViewport({ scale });
      const canvas = document.createElement("canvas");
      canvas.width = Math.round(viewport.width);
      canvas.height = Math.round(viewport.height);
      await page.render({ canvas, canvasContext: canvas.getContext("2d")!, viewport }).promise;
      const r = await ocrEngine().recognize(canvas, (p) => onProgress?.({ stage: "ocr", page: i, pages: n, progress: p.progress }));
      pages.push({ page: i, text: r.text, confidence: r.confidence, method: "ocr" });
      page.cleanup();
    }
  } finally {
    await task.destroy();
  }
  return { pages, pageCount };
}

export async function readDocument(bytes: Uint8Array, opts: { allowSvg?: boolean; onProgress?: ReadProgress } = {}): Promise<Reading> {
  const started = performance.now();
  opts.onProgress?.({ stage: "checking", page: 0, pages: 0, progress: 0 });
  const check = checkFile(bytes, { allowSvg: opts.allowSvg });
  if (!check.ok) {
    if (check.code === "TOO_LARGE") throw new ReadError("TOO_LARGE", "This file is over 8 MB. Use a smaller photo or scan.");
    if (check.code === "EMPTY") throw new ReadError("EMPTY", "This file is empty.");
    throw new ReadError("UNSUPPORTED", "Alouette reads PDF, JPG, JPEG and PNG files. Save the document in one of these formats and try again.");
  }
  let pages: PageText[];
  let pageCount = 1;
  try {
    if (check.kind === "pdf") {
      ({ pages, pageCount } = await readPdf(bytes, opts.onProgress));
    } else {
      const canvas = await imageToCanvas(bytes, check.kind);
      const r = await ocrEngine().recognize(canvas, (p) => opts.onProgress?.({ stage: "ocr", page: 1, pages: 1, progress: p.progress }));
      pages = [{ page: 1, text: r.text, confidence: r.confidence, method: "ocr" }];
    }
  } catch (e) {
    if (e instanceof ReadError) throw e;
    throw new ReadError("FAILED", "The reader stopped before finishing. Check your connection, reload the page and try again.");
  }
  const quality = judgeReading(pages);
  opts.onProgress?.({ stage: "done", page: pages.length, pages: pages.length, progress: 1 });
  const reading: Reading = {
    ...quality,
    kind: check.kind,
    pages,
    pageCount,
    skippedPages: Math.max(0, pageCount - MAX_PAGES),
    engine: quality.method === "pdf-text" ? "pdf.js text layer" : ocrEngine().id,
    ms: Math.round(performance.now() - started),
  };
  if (quality.status === "unreadable") {
    throw Object.assign(new ReadError("UNREADABLE", "We could not read any text in this file."), { reading });
  }
  return reading;
}
