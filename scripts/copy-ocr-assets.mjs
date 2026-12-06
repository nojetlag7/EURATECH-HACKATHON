// Copies the in-browser reading engines into public/ocr so they are served
// from this site: no CDN, no third-party script. Runs before every build.
import { copyFileSync, mkdirSync, existsSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const nm = (p) => join(root, "node_modules", p);
const out = join(root, "public", "ocr");
mkdirSync(join(out, "lang"), { recursive: true });

const files = [
  ["tesseract.js/dist/worker.min.js", "worker.min.js"],
  ["tesseract.js-core/tesseract-core-lstm.wasm.js", "tesseract-core-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-simd-lstm.wasm.js", "tesseract-core-simd-lstm.wasm.js"],
  ["tesseract.js-core/tesseract-core-relaxedsimd-lstm.wasm.js", "tesseract-core-relaxedsimd-lstm.wasm.js"],
  ["@tesseract.js-data/eng/4.0.0_best_int/eng.traineddata.gz", "lang/eng.traineddata.gz"],
  ["@tesseract.js-data/fra/4.0.0_best_int/fra.traineddata.gz", "lang/fra.traineddata.gz"],
  ["pdfjs-dist/build/pdf.worker.min.mjs", "pdf.worker.min.mjs"],
];
for (const [from, to] of files) {
  const src = nm(from);
  if (!existsSync(src)) throw new Error(`Missing ${from}: run npm install`);
  copyFileSync(src, join(out, to));
}
// Standard PDF fonts, so pdf.js can draw scanned pages that use them.
const fonts = nm("pdfjs-dist/standard_fonts");
mkdirSync(join(out, "standard_fonts"), { recursive: true });
const fontFiles = readdirSync(fonts);
for (const f of fontFiles) copyFileSync(join(fonts, f), join(out, "standard_fonts", f));
console.log(`[ocr] ${files.length + fontFiles.length} files copied to public/ocr`);
