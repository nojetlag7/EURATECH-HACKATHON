/**
 * Server-only Gemini wrapper. callStructured<T>(schema, parts):
 * asks for JSON with a schema derived from Zod, validates with safeParse,
 * retries once on an empty, cut-off or unparseable answer, checks the finish
 * reason, stops at a timeout and a token cap. Anything else becomes an AiError
 * that the UI turns into a fallback. Logs token counts and timing only, never content.
 */
import "server-only";
import { GoogleGenAI, FinishReason, type Part } from "@google/genai";
import { z } from "zod";

export class AiError extends Error {
  constructor(
    public code: "NOT_CONFIGURED" | "BLOCKED" | "EMPTY" | "PARSE" | "UPSTREAM" | "TIMEOUT" | "RATE_LIMITED",
    message: string,
    /** HTTP status from the AI service, when there was one. For the admin status page and logs; never shown to people. */
    public httpStatus?: number,
  ) {
    super(message);
  }
}

export type CallOptions = {
  /** Whole call, all attempts. Default 25 s. */
  timeoutMs?: number;
  /** Answer size cap. Default 2048 tokens. */
  maxOutputTokens?: number;
  /** Default 0.2: the model rewords, it does not invent. */
  temperature?: number;
};

/** What happened, for debugging. No content. */
export type CallMeta = { provider: "gemini"; model: string; attempts: number; ms: number; tokensIn: number; tokensOut: number };

let client: GoogleGenAI | null = null;
function getClient(): GoogleGenAI {
  const key = process.env.GEMINI_API_KEY;
  if (!key || !process.env.AI_MODEL) throw new AiError("NOT_CONFIGURED", "The AI service is not configured on this server.");
  client ??= new GoogleGenAI({ apiKey: key });
  return client;
}

export function aiConfigured(): boolean {
  return !!process.env.GEMINI_API_KEY && !!process.env.AI_MODEL;
}

function jsonSchemaFor(schema: z.ZodType): unknown {
  const js = z.toJSONSchema(schema, { target: "draft-2020-12" }) as Record<string, unknown>;
  delete js.$schema;
  return js;
}

function statusOf(e: unknown): number | undefined {
  const s = (e as { status?: unknown; code?: unknown })?.status ?? (e as { code?: unknown })?.code;
  return typeof s === "number" ? s : undefined;
}

export async function callStructuredWithMeta<T>(schema: z.ZodType<T>, parts: Part[], systemInstruction: string, opts: CallOptions = {}): Promise<{ data: T; meta: CallMeta }> {
  const ai = getClient();
  const model = process.env.AI_MODEL as string;
  const started = Date.now();
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 25_000);
  const meta: CallMeta = { provider: "gemini", model, attempts: 0, ms: 0, tokensIn: 0, tokensOut: 0 };
  let lastError: AiError = new AiError("EMPTY", "No answer.");
  for (let attempt = 0; attempt < 2; attempt++) {
    if (signal.aborted) throw new AiError("TIMEOUT", "The AI service took too long.");
    meta.attempts++;
    let res;
    try {
      res = await ai.models.generateContent({
        model,
        contents: [{ role: "user", parts }],
        config: {
          systemInstruction,
          responseMimeType: "application/json",
          responseJsonSchema: jsonSchemaFor(schema),
          maxOutputTokens: opts.maxOutputTokens ?? 2048,
          temperature: opts.temperature ?? 0.2,
          abortSignal: signal,
        },
      });
    } catch (e) {
      if (signal.aborted) throw new AiError("TIMEOUT", "The AI service took too long.");
      // A rate limit is not retried here: retrying makes it worse.
      if (statusOf(e) === 429) throw new AiError("RATE_LIMITED", "The AI service is busy. Try again in a minute.");
      const status = statusOf(e);
      lastError = new AiError("UPSTREAM", "The AI service did not answer.", status);
      console.warn(`[ai] model=${model} attempt=${meta.attempts} upstream status=${status ?? "none"}`);
      // A refused key or an unknown model will not change on a second try.
      if (status && status >= 400 && status < 500) break;
      continue;
    }
    const u = res.usageMetadata;
    meta.tokensIn += u?.promptTokenCount ?? 0;
    meta.tokensOut += u?.candidatesTokenCount ?? 0;
    meta.ms = Date.now() - started;
    console.info(`[ai] model=${model} attempt=${meta.attempts} tokens in=${u?.promptTokenCount ?? 0} out=${u?.candidatesTokenCount ?? 0} ms=${meta.ms}`);
    if (res.promptFeedback?.blockReason) throw new AiError("BLOCKED", "The AI service declined to read this.");
    const finish = res.candidates?.[0]?.finishReason;
    if (finish && finish !== FinishReason.STOP) {
      if (finish === FinishReason.MAX_TOKENS) {
        lastError = new AiError("EMPTY", "The answer was cut off.");
        continue;
      }
      throw new AiError("BLOCKED", "The AI service stopped before finishing.");
    }
    const text = res.text;
    if (!text) {
      lastError = new AiError("EMPTY", "The AI service returned nothing.");
      continue;
    }
    try {
      const parsed = schema.safeParse(JSON.parse(text));
      if (parsed.success) return { data: parsed.data, meta };
    } catch {
      /* fall through */
    }
    lastError = new AiError("PARSE", "We could not understand the AI answer.");
  }
  throw lastError;
}

export async function callStructured<T>(schema: z.ZodType<T>, parts: Part[], systemInstruction: string, opts: CallOptions = {}): Promise<T> {
  return (await callStructuredWithMeta(schema, parts, systemInstruction, opts)).data;
}
