import { z } from "zod";
import { errorJson, guard } from "@/lib/guard";
import { AiError, aiConfigured, callGrounded } from "@/lib/ai/client";
import { GENERAL_SYSTEM } from "@/lib/ai/prompts";
import { ASSISTANT_LANGS, redFlagQuestion } from "@/lib/assistant/answer";
import { checkGeneral, labelFor, orderSources, WebSource } from "@/lib/assistant/general";
import { medicalAdviceQuestion } from "@/lib/safety/medical";
import { redactSensitive } from "@/lib/safety/sensitive";

const In = z.object({
  question: z.string().trim().min(2).max(600),
  language: z.enum(ASSISTANT_LANGS).default("en"),
  kind: z.enum(["general", "current", "admin"]).default("general"),
  history: z.array(z.object({ role: z.enum(["user", "assistant"]), text: z.string().max(600) })).max(4).default([]),
});

/**
 * General and current questions: the AI answers with Google Search. The code
 * keeps only links the search returned, drops any sentence with a figure that
 * no returned source backs, and labels the answer. Red-flag and medical
 * questions never reach the model. Nothing is stored; the question is not logged.
 */
export async function POST(req: Request) {
  const g = await guard(req, undefined, 16 * 1024);
  if (g) return errorJson(g);
  const parsed = In.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  const question = redactSensitive(parsed.data.question).text;
  const history = parsed.data.history.map((h) => ({ ...h, text: redactSensitive(h.text).text }));

  if (redFlagQuestion(question).length) return errorJson({ status: 422, code: "RED_FLAG", message: "This needs a person, not an AI." });
  if (medicalAdviceQuestion(question)) return errorJson({ status: 422, code: "MEDICAL", message: "Alouette does not give medical advice. Ask a doctor or a pharmacist." });
  if (!aiConfigured()) return errorJson({ status: 503, code: "NOT_CONFIGURED", message: "AI is not configured on this server." });

  const prompt = JSON.stringify({ language: parsed.data.language, kind: parsed.data.kind, question, turns: history.slice(-4) });
  try {
    let r;
    try {
      r = await callGrounded(prompt, GENERAL_SYSTEM, { timeoutMs: 25_000, maxOutputTokens: 1024 });
    } catch (e) {
      // Live search refused (quota or plan): answer without it. With no sources,
      // the check below removes every sentence with a figure, and the label is
      // "General explanation".
      if (!(e instanceof AiError) || (e.code !== "RATE_LIMITED" && e.code !== "UPSTREAM")) throw e;
      console.info(`[assistant/general] search unavailable (${e.code}${e.httpStatus ? ` ${e.httpStatus}` : ""}), answering without it`);
      r = await callGrounded(prompt, GENERAL_SYSTEM, { timeoutMs: 20_000, maxOutputTokens: 1024, search: false });
    }
    const check = checkGeneral(r.text, r.supports, r.sources);
    if (!check.ok) {
      console.info(`[assistant/general] answer refused: ${check.reason}`);
      return errorJson({ status: 502, code: "AI_INVALID", message: "The AI answer did not pass Alouette's checks." });
    }
    const sources = orderSources(r.sources.filter((s) => WebSource.safeParse(s).success && s.url.startsWith("https://")));
    return Response.json({
      answer: check.text,
      label: labelFor(sources),
      sources,
      removedFigures: check.removed,
      meta: { searched: r.searched, ms: r.ms },
    });
  } catch (e) {
    const code = e instanceof AiError ? e.code : "UPSTREAM";
    if (code === "NOT_CONFIGURED") return errorJson({ status: 503, code, message: "AI is not configured on this server." });
    if (code === "RATE_LIMITED") return errorJson({ status: 429, code: "RATE_LIMITED", message: "The AI service is busy. Try again in a minute." });
    if (code === "TIMEOUT") return errorJson({ status: 504, code: "AI_ERROR", message: "The AI service took too long." });
    return errorJson({ status: 502, code: "AI_ERROR", message: "We could not get an AI answer right now." });
  }
}
