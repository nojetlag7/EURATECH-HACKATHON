import { randomUUID } from "node:crypto";
import { z } from "zod";
import { db, dbConfigured } from "@/lib/server/db";
import { storage, storageConfigured } from "@/lib/server/storage";
import { tokenOk } from "@/lib/server/token";
import { configStatus, configReady } from "@/lib/server/config-status";
import { aiConfigured, callStructured, checkModel, checkGenerate, AiError } from "@/lib/ai/client";

type Service = { ok: boolean; detail: string };

const HINT: Record<number, string> = {
  400: "the key or the request was refused: check GEMINI_API_KEY",
  401: "the key was refused: check GEMINI_API_KEY",
  403: "the key may not call this API or model: check the key's project in Google AI Studio",
  404: "this model id was not found: check AI_MODEL",
};

function aiDetail(e: AiError): string {
  const base = `${e.code}${e.httpStatus ? ` (HTTP ${e.httpStatus})` : ""}: ${e.message}`;
  return e.httpStatus && HINT[e.httpStatus] ? `${base} Likely cause: ${HINT[e.httpStatus]}.` : base;
}

/**
 * Admin status. Needs HEALTH_TOKEN, sent as "Authorization: Bearer <token>"
 * (never in the URL), compared in constant time. Without HEALTH_TOKEN the
 * route does not exist. Reports which settings are present (names only),
 * a round trip on Postgres and the bucket, and with ?probe=ai a one-line AI
 * call. No user data, no setting values.
 */
export async function GET(req: Request) {
  const expected = process.env.HEALTH_TOKEN;
  if (!expected) return new Response("Not found", { status: 404 });
  const auth = req.headers.get("authorization") ?? "";
  const given = auth.startsWith("Bearer ") ? auth.slice(7) : req.headers.get("x-health-token");
  if (!tokenOk(given, expected)) return Response.json({ error: { code: "BAD_TOKEN", message: "That code does not open the status page." } }, { status: 401, headers: { "cache-control": "no-store" } });

  const config = configStatus(process.env);
  const services: Record<string, Service> = {};

  if (!dbConfigured()) services.postgres = { ok: false, detail: "DATABASE_URL not set" };
  else {
    try {
      const counters = await db().rateCounter.count();
      const backups = await db().backup.count();
      services.postgres = { ok: true, detail: `rate_counters=${counters} backups=${backups}` };
    } catch (e) {
      services.postgres = { ok: false, detail: (e as Error).name };
    }
  }

  if (!storageConfigured()) services.objectStorage = { ok: false, detail: "AWS_* storage env vars not set" };
  else {
    const key = `health/${randomUUID()}.txt`;
    try {
      await storage().upload(key, "ok", { contentType: "text/plain" });
      const text = await (await storage().download(key)).text();
      await storage().delete(key);
      services.objectStorage = { ok: text === "ok", detail: text === "ok" ? "write, read, delete" : "read mismatch" };
    } catch (e) {
      services.objectStorage = { ok: false, detail: (e as Error).name };
    }
  }

  if (new URL(req.url).searchParams.get("probe") === "ai") {
    if (!aiConfigured()) services.ai = { ok: false, detail: "GEMINI_API_KEY or AI_MODEL not set" };
    else {
      const m = await checkModel();
      services.aiModel = m.ok
        ? { ok: true, detail: `key accepted, ${process.env.AI_MODEL} found (${m.ms} ms)` }
        : { ok: false, detail: m.timedOut ? `no answer from the AI service in ${m.ms} ms: check the server's network` : `HTTP ${m.httpStatus ?? "none"}${m.httpStatus && HINT[m.httpStatus] ? `. Likely cause: ${HINT[m.httpStatus]}` : ""}` };
      const g = await checkGenerate();
      services.aiPlain = g.ok
        ? { ok: true, detail: `plain answer in ${g.ms} ms` }
        : { ok: false, detail: g.timedOut ? `no plain answer in ${g.ms} ms` : `HTTP ${g.httpStatus ?? "none"} finish=${g.finish ?? "none"} after ${g.ms} ms` };
      const started = Date.now();
      try {
        const r = await callStructured(z.object({ ok: z.boolean() }), [{ text: "Return {\"ok\": true}." }], "Return JSON only.", { timeoutMs: 20_000, maxOutputTokens: 256 });
        services.ai = { ok: r.ok === true, detail: `${process.env.AI_MODEL} answered in ${Date.now() - started} ms` };
      } catch (e) {
        services.ai = { ok: false, detail: e instanceof AiError ? aiDetail(e) : (e as Error).name };
      }
    }
  }

  const ok = configReady(config) && Object.values(services).every((s) => s.ok);
  return Response.json(
    { ok, env: process.env.VERCEL_ENV ?? process.env.NODE_ENV, commit: (process.env.VERCEL_GIT_COMMIT_SHA ?? "").slice(0, 7) || null, config, services },
    { status: 200, headers: { "cache-control": "no-store" } },
  );
}
