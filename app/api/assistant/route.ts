import { errorJson, guard } from "@/lib/guard";
import { AiError, aiConfigured, callStructuredWithMeta } from "@/lib/ai/client";
import { ASSISTANT_SYSTEM } from "@/lib/ai/prompts";
import { AssistantIn, AssistantOut, checkAnswer, redFlagQuestion } from "@/lib/assistant/answer";
import { retrieve } from "@/lib/assistant/retrieve";
import { JourneyId } from "@/lib/contracts";
import { medicalAdviceQuestion } from "@/lib/safety/medical";
import { redactSensitive } from "@/lib/safety/sensitive";

/**
 * The assistant. Retrieval runs here from the registry; the model only rewords the
 * snippets and cites them; the answer is checked before it leaves. A red-flag question
 * never reaches the model, nor does a request for medical advice. A card number, an
 * IBAN or a password is removed before anything else. The model calls no tools: the
 * code ran them (retrieval, the person's plan as ids). Nothing is stored and the
 * question is never logged.
 */
export async function POST(req: Request) {
  const g = await guard(req, undefined, 32 * 1024);
  if (g) return errorJson(g);
  const parsed = AssistantIn.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  const { situation, language, plan, earlier } = parsed.data;
  const question = redactSensitive(parsed.data.question).text;
  const history = parsed.data.history.map((h) => ({ ...h, text: redactSensitive(h.text).text }));

  if (redFlagQuestion(question).length) return errorJson({ status: 422, code: "RED_FLAG", message: "This needs a person, not an AI." });
  if (medicalAdviceQuestion(question)) return errorJson({ status: 422, code: "MEDICAL", message: "Cachet does not give medical advice. Ask a doctor or a pharmacist." });
  if (!aiConfigured()) return errorJson({ status: 503, code: "NOT_CONFIGURED", message: "AI is not configured on this server." });

  const journey = JourneyId.safeParse(situation.journey).success ? (situation.journey as JourneyId) : undefined;
  const snippets = retrieve(question, { journey, nationality: situation.nationality, locale: language === "fr" ? "fr" : "en", plan });
  // Nothing in the list: say so without spending a model call.
  if (!snippets.length) return Response.json({ answer: null, cites: [], followUps: [], unsure: true, snippetIds: [] });

  const payload = {
    language,
    question,
    situation: {
      journey,
      homeCountry: situation.nationality === "ZZ" ? undefined : situation.nationality,
      arrived: situation.arrival === undefined ? undefined : situation.arrival === "arrived",
      permit: situation.permitNow,
      area: situation.region === "lille" ? "Lille" : situation.region === "other" ? "elsewhere in France" : undefined,
    },
    turns: history.slice(-4),
    earlierConversations: earlier,
    snippets: snippets.map((s) => ({ id: s.id, text: s.text })),
  };
  try {
    const { data, meta } = await callStructuredWithMeta(AssistantOut, [{ text: JSON.stringify(payload) }], ASSISTANT_SYSTEM, { timeoutMs: 20_000, maxOutputTokens: 1024 });
    const check = checkAnswer(data, snippets);
    if (!check.ok) {
      console.info(`[assistant] answer refused: ${check.reason}`);
      return errorJson({ status: 502, code: "AI_INVALID", message: "The AI answer did not pass Cachet's checks. Showing what the list says instead." });
    }
    return Response.json({ ...check.out, snippetIds: snippets.map((s) => s.id), meta: { provider: meta.provider, model: meta.model, ms: meta.ms } });
  } catch (e) {
    const code = e instanceof AiError ? e.code : "UPSTREAM";
    if (code === "NOT_CONFIGURED") return errorJson({ status: 503, code, message: "AI is not configured on this server." });
    if (code === "RATE_LIMITED") return errorJson({ status: 429, code: "RATE_LIMITED", message: "The AI service is busy. Try again in a minute." });
    if (code === "TIMEOUT") return errorJson({ status: 504, code: "AI_ERROR", message: "The AI service took too long." });
    return errorJson({ status: 502, code: "AI_ERROR", message: "We could not get an AI answer right now." });
  }
}
