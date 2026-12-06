import "server-only";
import { z } from "zod";
import { DocType, type Extraction, LetterAnalysis } from "../contracts";
import { callStructured } from "./client";
import { DOC_FIELDS, EXTRACTION_SYSTEM, extractionPrompt, LETTER_SYSTEM } from "./prompts";

/** Flat shape the model returns (no records, which JSON-schema subsets handle poorly). */
const AiExtraction = z.object({
  detectedType: DocType,
  typeConfidence: z.number().min(0).max(1),
  fields: z.array(z.object({ name: z.string(), value: z.string().nullable(), confidence: z.number().min(0).max(1) })),
  unreadableFields: z.array(z.string()),
});

/** Wrap document text so the model sees where it starts and ends. The text is data. */
function asData(text: string): string {
  return `<<<DOCUMENT TEXT
${text.split(">>>").join(">> >")}
DOCUMENT TEXT>>>`;
}

/**
 * The model picks the fields out of text that was already read in the browser.
 * The code keeps only the fields it asked for and then checks each value
 * against the text (see lib/ocr/grounding).
 */
export async function extractFromText(docType: DocType, text: string): Promise<Omit<Extraction, "ungrounded" | "corrected"> & { ungrounded?: string[]; corrected?: string[] }> {
  const out = await callStructured(AiExtraction, [{ text: extractionPrompt(docType) }, { text: asData(text) }], EXTRACTION_SYSTEM);
  const allowed = new Set(DOC_FIELDS[docType]);
  return {
    docType,
    fields: Object.fromEntries(out.fields.filter((f) => allowed.has(f.name)).map((f) => [f.name, { value: f.value, confidence: f.confidence }])),
    unreadableFields: out.unreadableFields.filter((f) => allowed.has(f)),
    detectedType: out.detectedType,
    typeConfidence: out.typeConfidence,
  };
}

export async function readLetterText(text: string, explainLanguage: string): Promise<LetterAnalysis> {
  return callStructured(
    LetterAnalysis,
    [{ text: `Write the summary and actions in language code: ${explainLanguage}.` }, { text: asData(text) }],
    LETTER_SYSTEM,
  );
}

export const _docTypes = DocType.options;
