/**
 * Browser side of the assistant: asks the server to reword the snippets it found.
 * The answer is only shown if the server's checks passed; any failure keeps the
 * answer built from the list, so a person always gets something with sources.
 */
import type { PlanSummary } from "./context";

export type AiOutcome =
  | { kind: "ok"; answer: string; cites: string[]; followUps: string[] }
  /** The server has AI answers switched off (no key, or demo mode): 503. */
  | { kind: "off" }
  /** Too many requests: 429. */
  | { kind: "busy" }
  /** The model's answer failed the checks (invented figure, unknown source...): 502 AI_INVALID. */
  | { kind: "invalid" }
  /** Anything else: network, timeout, model error. */
  | { kind: "error" };

export type AiRequest = {
  question: string;
  situation: { journey?: string; nationality?: string; arrival?: string; permitNow?: string; region?: "lille" | "other" };
  plan?: PlanSummary;
  earlier?: string[];
  language: string;
  history: { role: "user" | "assistant"; text: string }[];
};

type Fetch = (input: string, init?: RequestInit) => Promise<Response>;

export type GeneralOutcome =
  | { kind: "ok"; answer: string; label: "official" | "general"; sources: { title: string; url: string }[]; removedFigures: number }
  | { kind: "off" }
  | { kind: "busy" }
  | { kind: "invalid" }
  | { kind: "error" };

/** General and current questions: the server asks the AI with live search and checks the answer. */
export async function requestGeneralAnswer(
  body: { question: string; language: string; kind: "general" | "current" | "admin"; history: { role: "user" | "assistant"; text: string }[] },
  fetchImpl: Fetch = fetch,
): Promise<GeneralOutcome> {
  try {
    const r = await fetchImpl("/api/assistant/general", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) });
    const j = (await r.json().catch(() => null)) as {
      answer?: string;
      label?: "official" | "general";
      sources?: { title: string; url: string }[];
      removedFigures?: number;
      error?: { code?: string };
    } | null;
    if (r.ok && j?.answer) return { kind: "ok", answer: j.answer, label: j.label ?? "general", sources: (j.sources ?? []).filter((s) => s.url.startsWith("https://")), removedFigures: j.removedFigures ?? 0 };
    if (r.status === 503 || j?.error?.code === "NOT_CONFIGURED") return { kind: "off" };
    if (r.status === 429) return { kind: "busy" };
    if (j?.error?.code === "AI_INVALID") return { kind: "invalid" };
    return { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}

export async function requestAiAnswer(body: AiRequest, fetchImpl: Fetch = fetch): Promise<AiOutcome> {
  try {
    const r = await fetchImpl("/api/assistant", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(body),
    });
    const j = (await r.json().catch(() => null)) as {
      answer?: string | null;
      cites?: string[];
      followUps?: string[];
      error?: { code?: string };
    } | null;
    if (r.ok && j?.answer) return { kind: "ok", answer: j.answer, cites: j.cites ?? [], followUps: j.followUps ?? [] };
    if (r.ok) return { kind: "error" };
    if (r.status === 503 || j?.error?.code === "NOT_CONFIGURED") return { kind: "off" };
    if (r.status === 429) return { kind: "busy" };
    if (j?.error?.code === "AI_INVALID") return { kind: "invalid" };
    return { kind: "error" };
  } catch {
    return { kind: "error" };
  }
}
