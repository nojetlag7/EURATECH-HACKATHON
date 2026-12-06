/**
 * Server-only Gemini wrapper. callStructured<T>(schema, parts):
 * asks for JSON with a schema derived from Zod, validates with safeParse,
 * retries once on an empty, cut-off or unparseable answer, checks the finish
 * reason, stops at a timeout and a token cap. Anything else becomes an AiError
 * that the UI turns into a fallback. Logs token counts and timing only, never content.
 */
import "server-only";
import { GoogleGenAI, FinishReason, ThinkingLevel, type Part } from "@google/genai";
import { z } from "zod";
import { thinks } from "./models";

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

/**
 * Admin check: asks the AI service for the configured model's details. Quick,
 * no prompt, no content. Answers whether the key is accepted and the model exists.
 */
export async function checkModel(timeoutMs = 10_000): Promise<{ ok: boolean; httpStatus?: number; ms: number; timedOut?: boolean }> {
  const started = Date.now();
  try {
    await getClient().models.get({ model: process.env.AI_MODEL as string, config: { abortSignal: AbortSignal.timeout(timeoutMs) } });
    return { ok: true, ms: Date.now() - started };
  } catch (e) {
    const ms = Date.now() - started;
    return { ok: false, httpStatus: statusOf(e), ms, timedOut: (e as Error)?.name === "TimeoutError" || (e as Error)?.name === "AbortError" };
  }
}

/** Admin check: a plain one-word answer, no schema. Separates "the model answers" from "structured answers fail". */
export async function checkGenerate(timeoutMs = 20_000): Promise<{ ok: boolean; httpStatus?: number; ms: number; timedOut?: boolean; finish?: string }> {
  const started = Date.now();
  const model = process.env.AI_MODEL as string;
  try {
    const r = await getClient().models.generateContent({
      model,
      contents: "Reply with the single word: ok",
      config: { maxOutputTokens: 64, ...(thinks(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}), abortSignal: AbortSignal.timeout(timeoutMs) },
    });
    return { ok: !!r.text, ms: Date.now() - started, finish: r.candidates?.[0]?.finishReason };
  } catch (e) {
    const name = (e as Error)?.name;
    return { ok: false, httpStatus: statusOf(e), ms: Date.now() - started, timedOut: name === "TimeoutError" || name === "AbortError" };
  }
}

export type Grounded = {
  text: string;
  /** Only what the search returned: the site name and the link. */
  sources: { title: string; url: string }[];
  /** Spans of the answer and the indexes of the sources that back them. */
  supports: { text: string; sources: number[] }[];
  searched: boolean;
  ms: number;
};

/**
 * A plain-text answer with Google Search grounding. Used for general and
 * current questions. Links come from the search metadata, never from the text.
 */
export async function callGrounded(prompt: string, systemInstruction: string, opts: CallOptions & { search?: boolean } = {}): Promise<Grounded> {
  const ai = getClient();
  const model = process.env.AI_MODEL as string;
  const started = Date.now();
  const signal = AbortSignal.timeout(opts.timeoutMs ?? 25_000);
  let res;
  try {
    res = await ai.models.generateContent({
      model,
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      config: {
        systemInstruction,
        ...(opts.search === false ? {} : { tools: [{ googleSearch: {} }] }),
        maxOutputTokens: opts.maxOutputTokens ?? 1024,
        temperature: opts.temperature ?? 0.3,
        ...(thinks(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
        abortSignal: signal,
      },
    });
  } catch (e) {
    if (signal.aborted) throw new AiError("TIMEOUT", "The AI service took too long.");
    const status = statusOf(e);
    if (status === 429) throw new AiError("RATE_LIMITED", "The AI service is busy. Try again in a minute.", status);
    console.warn(`[ai] grounded model=${model} upstream status=${status ?? "none"}`);
    throw new AiError("UPSTREAM", "The AI service did not answer.", status);
  }
  const u = res.usageMetadata;
  const ms = Date.now() - started;
  console.info(`[ai] grounded model=${model} tokens in=${u?.promptTokenCount ?? 0} out=${u?.candidatesTokenCount ?? 0} ms=${ms}`);
  if (res.promptFeedback?.blockReason) throw new AiError("BLOCKED", "The AI service declined to answer.");
  const cand = res.candidates?.[0];
  const finish = cand?.finishReason;
  if (finish && finish !== FinishReason.STOP && finish !== FinishReason.MAX_TOKENS) throw new AiError("BLOCKED", "The AI service stopped before finishing.");
  const text = res.text ?? "";
  if (!text.trim()) throw new AiError("EMPTY", "The AI service returned nothing.");
  const gm = cand?.groundingMetadata;
  const sources = (gm?.groundingChunks ?? [])
    // Kept in order, even an unusable one: supports point into this list by index.
    .map((c) => ({ title: (c.web?.title ?? c.web?.domain ?? "").slice(0, 200), url: c.web?.uri ?? "" }));
  const supports = (gm?.groundingSupports ?? []).map((s) => ({ text: s.segment?.text ?? "", sources: s.groundingChunkIndices ?? [] }));
  return { text, sources, supports, searched: (gm?.webSearchQueries?.length ?? 0) > 0 || sources.length > 0, ms };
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
          // Gemini 3 models think before answering by default, which can take
          // longer than our timeout. Picking fields and rewording needs little.
          ...(thinks(model) ? { thinkingConfig: { thinkingLevel: ThinkingLevel.LOW } } : {}),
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
