import { ExtractRequest, Extraction } from "@/lib/contracts";
import { checkConsent, errorJson, guard } from "@/lib/guard";
import { AiError, aiConfigured } from "@/lib/ai/client";
import { extractFromText } from "@/lib/ai/extract";
import { ungroundedFields, plainValue } from "@/lib/ocr/grounding";
import { MIN_CONFIDENCE } from "@/lib/engine/checks";

/**
 * Picks the fields out of a document's text. The browser has already read the
 * file (PDF text or OCR); only that text arrives here, never the file. The text
 * is not stored and not logged.
 */
export async function POST(req: Request) {
  const g = await guard(req, process.env, 64_000);
  if (g) return errorJson(g);
  const parsed = ExtractRequest.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  const body = parsed.data;

  const consent = checkConsent(body.hash, body.consented);
  if (consent) return errorJson(consent);
  if (!aiConfigured()) {
    return errorJson({ status: 503, code: "NOT_CONFIGURED", message: "The text was read, but the AI that picks out the fields is not set up on this server yet." });
  }

  try {
    const out = await extractFromText(body.docType, body.text);
    // The code decides: a value the AI gives that is not in the text read from the
    // document is kept for the person to see, but cannot count as readable.
    for (const f of Object.keys(out.fields)) out.fields[f] = { ...out.fields[f], value: plainValue(out.fields[f].value) };
    const ungrounded = ungroundedFields(out.fields, body.text);
    for (const f of ungrounded) out.fields[f] = { value: out.fields[f].value, confidence: Math.min(out.fields[f].confidence, MIN_CONFIDENCE - 0.01) };
    const extraction = Extraction.parse({ ...out, ungrounded, corrected: [], fileName: body.fileName, hash: body.hash, reading: body.reading });
    return Response.json({ extraction });
  } catch (e) {
    if (e instanceof AiError && e.code === "RATE_LIMITED") return errorJson({ status: 429, code: "RATE_LIMITED", message: e.message });
    return errorJson({ status: 502, code: "AI_ERROR", message: "The text was read, but the AI could not pick out the fields. Try again in a minute." });
  }
}
