import { z } from "zod";
import { errorJson, guard } from "@/lib/guard";
import { callStructured, AiError } from "@/lib/ai/client";
import { EXPLAIN_SYSTEM } from "@/lib/ai/prompts";

const Body = z.object({ term: z.string().min(1).max(80), language: z.string().default("en") });
const Out = z.object({ plain: z.string() });

/** Unknown words only. The answer is labelled and never stored as a fact. */
export async function POST(req: Request) {
  const g = await guard(req);
  if (g) return errorJson(g);
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  try {
    const out = await callStructured(Out, [{ text: `Word: ${parsed.data.term}. Answer in language code ${parsed.data.language}.` }], EXPLAIN_SYSTEM);
    return Response.json({ term: parsed.data.term, plain: out.plain, label: "AI explanation, not checked" });
  } catch (e) {
    const code = e instanceof AiError && e.code === "NOT_CONFIGURED" ? "NOT_CONFIGURED" : "AI_ERROR";
    return errorJson({ status: 502, code, message: "We could not explain this word right now." });
  }
}
