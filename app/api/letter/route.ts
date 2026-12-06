import { z } from "zod";
import { ExplainLanguage } from "@/lib/contracts";
import { checkConsent, errorJson, guard } from "@/lib/guard";
import { readLetterText } from "@/lib/ai/extract";
import { AiError, aiConfigured } from "@/lib/ai/client";
import { decideLetter, groundLetter } from "@/lib/letter/analyze";

/** The browser sends the letter's text, already read on the device. Not stored, not logged. */
const Body = z.object({
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  fileName: z.string().max(200),
  text: z.string().min(1).max(24_000),
  explainLanguage: ExplainLanguage.default("en"),
  consented: z.boolean().default(false),
});

export async function POST(req: Request) {
  const g = await guard(req, process.env, 64_000);
  if (g) return errorJson(g);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  const body = parsed.data;

  const consent = checkConsent(body.hash, body.consented);
  if (consent) return errorJson(consent);
  if (!aiConfigured()) {
    return errorJson({ status: 503, code: "NOT_CONFIGURED", message: "The letter was read, but the AI that explains it is not set up on this server yet." });
  }
  try {
    const analysis = groundLetter(await readLetterText(body.text, body.explainLanguage), body.text);
    // The model reads; the code decides whether to stop.
    return Response.json({ result: decideLetter(analysis) });
  } catch (e) {
    if (e instanceof AiError && e.code === "RATE_LIMITED") return errorJson({ status: 429, code: "RATE_LIMITED", message: e.message });
    return errorJson({ status: 502, code: "AI_ERROR", message: "The letter was read, but the AI could not explain it. Try again in a minute." });
  }
}
