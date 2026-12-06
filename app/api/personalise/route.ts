import { errorJson, guard } from "@/lib/guard";
import { callStructured, AiError } from "@/lib/ai/client";
import { WHY_SYSTEM } from "@/lib/ai/prompts";
import { checkReword, RewordIn, RewordOut } from "@/lib/ai/whyLines";
import { scanRedFlags } from "@/lib/safety/redflags";
import { facts } from "@/lib/content";

/**
 * Rewords the deterministic "why this is on your path" lines. The answer is
 * checked against the lines sent (ids, numbers, fact ids) before it leaves the
 * server; the browser checks it again. Lines that mention a red-flag term are
 * refused: those go to a person, never to the model.
 */
export async function POST(req: Request) {
  const g = await guard(req, undefined, 64 * 1024);
  if (g) return errorJson(g);
  const parsed = RewordIn.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return errorJson({ status: 400, code: "BAD_REQUEST", message: "The request was not understood." });
  if (parsed.data.lines.some((l) => scanRedFlags(l.text).length > 0)) {
    return errorJson({ status: 400, code: "BAD_REQUEST", message: "These lines need a person, not an AI." });
  }
  try {
    const out = await callStructured(RewordOut, [{ text: JSON.stringify(parsed.data) }], WHY_SYSTEM);
    const check = checkReword(parsed.data.lines, out, facts.map((f) => f.id));
    if (!check.ok) return errorJson({ status: 502, code: "AI_ERROR", message: "The reworded lines did not match. Showing the original lines." });
    return Response.json({ lines: check.lines.map(({ id, text }) => ({ id, text })) });
  } catch (e) {
    if (e instanceof AiError && e.code === "NOT_CONFIGURED") return errorJson({ status: 503, code: "NOT_CONFIGURED", message: "AI is not configured on this server." });
    return errorJson({ status: 502, code: "AI_ERROR", message: "We could not reword the lines right now." });
  }
}
