import { z } from "zod";
import { SituationReading } from "@/lib/contracts";
import { errorJson, guard } from "@/lib/guard";
import { AiError, callStructured } from "@/lib/ai/client";
import { SITUATION_SYSTEM } from "@/lib/ai/prompts";
import { scanRedFlags } from "@/lib/safety/redflags";

const Body = z.object({
  text: z.string().min(3).max(1200),
  steps: z.array(z.object({ id: z.string().max(80), title: z.string().max(160) })).max(60),
  consented: z.boolean().default(false),
});

/**
 * The AI sorts the person's words into fixed enums. The code then checks the
 * step id against the plan, re-runs the red-flag rules, and the playbooks decide
 * the steps. Nothing is stored; the text is not logged.
 */
export async function POST(req: Request) {
  const g = await guard(req, process.env, 16_000);
  if (g) return errorJson(g);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  const { text, steps, consented } = parsed.data;
  if (!consented) return errorJson({ status: 403, code: "CONSENT_REQUIRED", message: "Accept the consent screen first." });
  try {
    const list = steps.map((s) => `${s.id}: ${s.title}`).join("\n");
    const out = await callStructured(SituationReading, [{ text: `Steps in this person's plan:\n${list}\n\nTheir words:\n"""${text}"""` }], SITUATION_SYSTEM);
    const ids = new Set(steps.map((s) => s.id));
    const reading: SituationReading = {
      ...out,
      stepId: out.stepId && ids.has(out.stepId) ? out.stepId : null,
      // The rules can only add a stop, never remove one.
      legalDecision: out.legalDecision || scanRedFlags(text).length > 0,
    };
    return Response.json({ reading, source: "ai" });
  } catch (e) {
    const code = e instanceof AiError && e.code === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "AI_ERROR";
    return errorJson({ status: 502, code, message: "The AI reader is not available right now." });
  }
}
