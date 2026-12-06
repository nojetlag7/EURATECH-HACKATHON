"use client";
/**
 * Documents and letters, end to end:
 *   read on the device (PDF text or OCR)  ->  send only the text to the AI, after consent
 *   ->  the code checks the AI's values against the text  ->  the rules decide.
 * The fictional samples go through exactly the same steps as a person's own file.
 */
import { sha256Hex } from "./hash";
import type { DocType, Extraction, LetterAnalysis, LetterResult, ReadingSummary } from "./contracts";
import { decideLetter } from "./letter/analyze";
import { readDocument, ReadError, type Reading, type ReadProgress } from "./ocr/read";
import { textForAi } from "./ocr/quality";
import { MAX_FILE_BYTES } from "./ocr/filetype";
import { DOC_FIELDS } from "./ai/prompts";
import { scanRedFlags } from "./safety/redflags";

export const MAX_FILE = MAX_FILE_BYTES;

export type UploadError = {
  code: string;
  message: string;
  /** Set when the file was read but nothing useful could be done with it. */
  reading?: ReadingSummary;
};
export type { ReadProgress };

async function post<T>(url: string, body: unknown): Promise<T> {
  let r: Response;
  try {
    r = await fetch(url, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
  } catch {
    throw { code: "OFFLINE", message: "No connection. The document was read on your device, but the next step needs the internet." } as UploadError;
  }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw (j.error ?? { code: "AI_ERROR", message: "Something went wrong. Try again." }) as UploadError;
  return j as T;
}

function summarise(r: Reading): ReadingSummary {
  return {
    method: r.method,
    engine: r.engine.slice(0, 80),
    pages: r.pages.length,
    pageCount: r.pageCount,
    ocrConfidence: r.ocrConfidence,
    unreadablePages: r.unreadablePages,
    skippedPages: r.skippedPages,
  };
}

async function read(bytes: Uint8Array, allowSvg: boolean, onProgress?: ReadProgress): Promise<Reading> {
  try {
    return await readDocument(bytes, { allowSvg, onProgress });
  } catch (e) {
    if (e instanceof ReadError) {
      const reading = (e as ReadError & { reading?: Reading }).reading;
      throw { code: e.code, message: e.message, reading: reading ? summarise(reading) : undefined } as UploadError;
    }
    throw { code: "FAILED", message: "The reader stopped before finishing. Reload the page and try again." } as UploadError;
  }
}

async function bytesOf(file: File): Promise<Uint8Array> {
  if (file.size > MAX_FILE) throw { code: "TOO_LARGE", message: "This file is over 8 MB. Use a smaller photo or scan." } as UploadError;
  return new Uint8Array(await file.arrayBuffer());
}

async function sampleBytes(fileName: string): Promise<Uint8Array> {
  const r = await fetch(`/samples/${encodeURIComponent(fileName)}`);
  if (!r.ok) throw { code: "FAILED", message: "The sample could not be loaded." } as UploadError;
  return new Uint8Array(await r.arrayBuffer());
}

async function extractBytes(bytes: Uint8Array, fileName: string, docType: DocType, consented: boolean, allowSvg: boolean, onProgress?: ReadProgress): Promise<Extraction> {
  const hash = await sha256Hex(bytes.slice().buffer);
  const reading = await read(bytes, allowSvg, onProgress);
  const text = textForAi(reading.pages);
  const summary = summarise(reading);
  const textPreview = text.slice(0, 6000);
  try {
    const { extraction } = await post<{ extraction: Extraction }>("/api/extract", { docType, hash, fileName: fileName.slice(0, 200), text, reading: summary, consented });
    return { ...extraction, textPreview };
  } catch (e) {
    const err = e as UploadError;
    if (err.code !== "NOT_CONFIGURED") throw { ...err, reading: summary } as UploadError;
    // The text was read for real; only the AI step is missing. Keep what was read,
    // with every field marked unreadable, so the rules say "Could not read".
    return {
      docType,
      fields: {},
      unreadableFields: [...DOC_FIELDS[docType]],
      corrected: [],
      ungrounded: [],
      fileName,
      hash,
      reading: summary,
      textPreview,
      aiUnavailable: true,
    };
  }
}

export function extractFile(file: File, docType: DocType, consented: boolean, onProgress?: ReadProgress): Promise<Extraction> {
  return bytesOf(file).then((b) => extractBytes(b, file.name, docType, consented, false, onProgress));
}

/** A fictional sample, read by the same pipeline as a real file. */
export function extractSample(fileName: string, docType: DocType, onProgress?: ReadProgress): Promise<Extraction> {
  return sampleBytes(fileName).then((b) => extractBytes(b, fileName, docType, false, true, onProgress));
}

export type LetterOutcome = { result: LetterResult; reading: ReadingSummary; aiUnavailable?: boolean };

async function letterBytes(bytes: Uint8Array, fileName: string, explainLanguage: string, consented: boolean, allowSvg: boolean, onProgress?: ReadProgress): Promise<LetterOutcome> {
  const hash = await sha256Hex(bytes.slice().buffer);
  const reading = await read(bytes, allowSvg, onProgress);
  const text = textForAi(reading.pages);
  const summary = summarise(reading);
  const local = (): LetterAnalysis => ({ sender: "", letterType: "", summary: "", actions: [], requestedDocuments: [], dates: [], containsLegalDecision: false, extractedText: text });
  // A letter about a refusal, an order to leave or a court stops here, on the
  // device, before any AI sees it.
  if (scanRedFlags(text).length) return { result: decideLetter({ ...local(), containsLegalDecision: true }), reading: summary };
  try {
    const { result } = await post<{ result: LetterResult }>("/api/letter", { hash, fileName: fileName.slice(0, 200), text, explainLanguage, consented });
    return { result, reading: summary };
  } catch (e) {
    const err = e as UploadError;
    if (err.code !== "NOT_CONFIGURED") throw { ...err, reading: summary } as UploadError;
    return { result: decideLetter(local()), reading: summary, aiUnavailable: true };
  }
}

export function readLetterFile(file: File, explainLanguage: string, consented: boolean, onProgress?: ReadProgress): Promise<LetterOutcome> {
  return bytesOf(file).then((b) => letterBytes(b, file.name, explainLanguage, consented, false, onProgress));
}

export function readLetterSample(fileName: string, explainLanguage: string, onProgress?: ReadProgress): Promise<LetterOutcome> {
  return sampleBytes(fileName).then((b) => letterBytes(b, fileName, explainLanguage, false, true, onProgress));
}

export type RuntimeConfig = { env: string; aiConfigured: boolean; backups: boolean };

export function fetchRuntimeConfig() {
  return fetch("/api/config").then((r) => r.json() as Promise<RuntimeConfig>);
}
