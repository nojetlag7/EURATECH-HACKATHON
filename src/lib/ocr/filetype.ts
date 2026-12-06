/**
 * File checks before any reading. The type is decided by the file's first bytes,
 * not by its name or the browser's guess. Pure: runs in the browser and in tests.
 */

export type FileKind = "pdf" | "jpeg" | "png" | "svg";

export const MAX_FILE_BYTES = 8 * 1024 * 1024;
export const MAX_PAGES = 10;

export type FileCheck = { ok: true; kind: FileKind } | { ok: false; code: "UNSUPPORTED" | "TOO_LARGE" | "EMPTY" };

function startsWith(bytes: Uint8Array, sig: number[], offset = 0): boolean {
  if (bytes.length < offset + sig.length) return false;
  for (let i = 0; i < sig.length; i++) if (bytes[offset + i] !== sig[i]) return false;
  return true;
}

/** Skip a UTF-8 byte-order mark and leading whitespace, then read a short ASCII prefix. */
function textPrefix(bytes: Uint8Array, n = 64): string {
  let i = startsWith(bytes, [0xef, 0xbb, 0xbf]) ? 3 : 0;
  while (i < bytes.length && (bytes[i] === 0x20 || bytes[i] === 0x09 || bytes[i] === 0x0a || bytes[i] === 0x0d)) i++;
  let s = "";
  for (let j = i; j < Math.min(bytes.length, i + n); j++) s += String.fromCharCode(bytes[j]);
  return s.toLowerCase();
}

export function sniff(bytes: Uint8Array): FileKind | null {
  if (startsWith(bytes, [0x25, 0x50, 0x44, 0x46, 0x2d])) return "pdf"; // %PDF-
  if (startsWith(bytes, [0xff, 0xd8, 0xff])) return "jpeg";
  if (startsWith(bytes, [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a])) return "png";
  const head = textPrefix(bytes);
  if (head.startsWith("<svg") || (head.startsWith("<?xml") && head.includes("svg"))) return "svg";
  return null;
}

/**
 * A person's own file must be a PDF, JPG/JPEG or PNG under 8 MB.
 * SVG is accepted only for the fictional samples that ship with the app.
 */
export function checkFile(bytes: Uint8Array, opts: { allowSvg?: boolean } = {}): FileCheck {
  if (bytes.length === 0) return { ok: false, code: "EMPTY" };
  if (bytes.length > MAX_FILE_BYTES) return { ok: false, code: "TOO_LARGE" };
  const kind = sniff(bytes);
  if (!kind || (kind === "svg" && !opts.allowSvg)) return { ok: false, code: "UNSUPPORTED" };
  return { ok: true, kind };
}
