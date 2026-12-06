"use client";
/**
 * The OCR engine, behind an interface so it can be replaced (for example by a
 * cloud OCR service) without touching the pages that use it. The default runs
 * Tesseract in the browser: the image never leaves the device to be read.
 * Every engine file and language file is served from this site (public/ocr).
 */

export type OcrResult = { text: string; confidence: number };
export type OcrProgress = (p: { status: string; progress: number }) => void;

export interface OcrEngine {
  readonly id: string;
  recognize(image: HTMLCanvasElement, onProgress?: OcrProgress): Promise<OcrResult>;
  dispose(): Promise<void>;
}

type TesseractWorker = Awaited<ReturnType<typeof import("tesseract.js")["createWorker"]>>;

class TesseractEngine implements OcrEngine {
  readonly id = "tesseract-7 (fra+eng, in the browser)";
  private worker: Promise<TesseractWorker> | null = null;
  private listener: OcrProgress | undefined;

  private start(): Promise<TesseractWorker> {
    this.worker ??= import("tesseract.js").then(({ createWorker, OEM }) =>
      createWorker(["fra", "eng"], OEM.LSTM_ONLY, {
        workerPath: "/ocr/worker.min.js",
        corePath: "/ocr",
        langPath: "/ocr/lang",
        gzip: true,
        workerBlobURL: false,
        logger: (m) => this.listener?.({ status: m.status, progress: m.progress }),
      }),
    );
    this.worker.catch(() => {
      this.worker = null;
    });
    return this.worker;
  }

  async recognize(image: HTMLCanvasElement, onProgress?: OcrProgress): Promise<OcrResult> {
    const w = await this.start();
    this.listener = onProgress;
    try {
      const { data } = await w.recognize(image);
      return { text: data.text ?? "", confidence: Math.max(0, Math.min(1, (data.confidence ?? 0) / 100)) };
    } finally {
      this.listener = undefined;
    }
  }

  async dispose() {
    const w = this.worker;
    this.worker = null;
    if (w) await (await w).terminate();
  }
}

let engine: OcrEngine | null = null;

/** One engine per tab, reused across documents. */
export function ocrEngine(): OcrEngine {
  engine ??= new TesseractEngine();
  return engine;
}
