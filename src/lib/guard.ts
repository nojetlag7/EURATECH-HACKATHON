/**
 * Guard for every API route: origin check, per-IP rate limit, size limit,
 * daily cap, and the consent check for a person's own documents.
 * Counters live in Postgres (Neon) when DATABASE_URL is set, so limits hold
 * across server instances. Without it they fall back to process memory.
 */
import { isSampleHash } from "./engine/cache";

export const MAX_BYTES = 8 * 1024 * 1024;
export const PER_MINUTE = 20;

export type GuardError = { status: number; code: "FORBIDDEN_ORIGIN" | "RATE_LIMITED" | "TOO_LARGE" | "CONSENT_REQUIRED"; message: string };

type Env = { ALLOWED_ORIGIN?: string; NODE_ENV?: string; DAILY_REQUEST_CAP?: string };

const minuteHits = new Map<string, number[]>();
let daily = { day: "", count: 0 };

export function _resetGuard() {
  minuteHits.clear();
  tileHits.clear();
  daily = { day: "", count: 0 };
}

export function checkOrigin(headers: Headers, env: Env): GuardError | null {
  const origin = headers.get("origin") ?? "";
  const referer = headers.get("referer") ?? "";
  const allowed = (env.ALLOWED_ORIGIN ?? "").split(",").map((s) => s.trim()).filter(Boolean);
  const isLocal = (u: string) => /^https?:\/\/(localhost|127\.0\.0\.1)(:\d+)?(\/|$)/.test(u);
  // Same origin as the request itself (covers preview deployments, whose
  // addresses change). A page on another site cannot set this host.
  const host = headers.get("x-forwarded-host") ?? headers.get("host") ?? "";
  const sameHost = (u: string) => {
    if (!host) return false;
    try {
      const url = new URL(u);
      return url.host === host && (url.protocol === "https:" || env.NODE_ENV !== "production");
    } catch {
      return false;
    }
  };
  const ok = (u: string) => !!u && (allowed.some((a) => u === a || u.startsWith(a + "/")) || sameHost(u) || (env.NODE_ENV !== "production" && isLocal(u)));
  if (ok(origin) && (!referer || ok(referer))) return null;
  if (!origin && ok(referer)) return null;
  // Browsers mark their own same-origin GETs; another site cannot set this header.
  if (!origin && !referer && headers.get("sec-fetch-site") === "same-origin") return null;
  return { status: 403, code: "FORBIDDEN_ORIGIN", message: "This request did not come from this site." };
}

export function checkRate(ip: string, now = Date.now()): GuardError | null {
  const hits = (minuteHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= PER_MINUTE) return { status: 429, code: "RATE_LIMITED", message: "Too many requests. Wait a minute and try again." };
  hits.push(now);
  minuteHits.set(ip, hits);
  return null;
}

const tileHits = new Map<string, number[]>();

/** A looser per-IP limit for map tiles: a map view needs a dozen at once, a scraper needs thousands. In memory, per instance. */
export function checkTileRate(ip: string, now = Date.now(), limit = 240): GuardError | null {
  const hits = (tileHits.get(ip) ?? []).filter((t) => now - t < 60_000);
  if (hits.length >= limit) return { status: 429, code: "RATE_LIMITED", message: RATE_MSG };
  hits.push(now);
  tileHits.set(ip, hits);
  if (tileHits.size > 5_000) for (const [k, v] of tileHits) if (!v.some((t) => now - t < 60_000)) tileHits.delete(k);
  return null;
}

export function checkDaily(env: Env, now = new Date()): GuardError | null {
  const day = now.toISOString().slice(0, 10);
  if (daily.day !== day) daily = { day, count: 0 };
  const cap = Number(env.DAILY_REQUEST_CAP ?? 300);
  if (daily.count >= cap) return { status: 429, code: "RATE_LIMITED", message: "The daily limit was reached. Try again tomorrow." };
  daily.count++;
  return null;
}

export function checkSize(contentLength: number | null): GuardError | null {
  if (contentLength !== null && contentLength > MAX_BYTES) return { status: 413, code: "TOO_LARGE", message: "This file is over 8 MB. Use a smaller photo or scan." };
  return null;
}

/** A person's own document needs their consent first. The fictional samples, known by their exact bytes, do not. */
export function checkConsent(hash: string, consented: boolean): GuardError | null {
  if (isSampleHash(hash) || consented) return null;
  return { status: 403, code: "CONSENT_REQUIRED", message: "Accept the consent screen before reading your own document." };
}

const RATE_MSG = "Too many requests. Wait a minute and try again.";
const DAILY_MSG = "The daily limit was reached. Try again tomorrow.";

/** Shared counters in Postgres. Fails open to the in-memory counters if the database is unreachable. */
async function checkCountersDb(ip: string, env: Env, now = new Date()): Promise<GuardError | null> {
  const { hit, ipKey, minuteStart, dayStart } = await import("./server/counters");
  try {
    const perIp = await hit(ipKey(ip), minuteStart(now));
    if (perIp > PER_MINUTE) return { status: 429, code: "RATE_LIMITED", message: RATE_MSG };
    const day = await hit("day", dayStart(now));
    if (day > Number(env.DAILY_REQUEST_CAP ?? 300)) return { status: 429, code: "RATE_LIMITED", message: DAILY_MSG };
    return null;
  } catch {
    return checkRate(ip) ?? checkDaily(env);
  }
}

export async function guard(req: Request, env: Env & { DATABASE_URL?: string } = process.env as Env, maxBytes = MAX_BYTES): Promise<GuardError | null> {
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0].trim() || "local";
  const len = Number(req.headers.get("content-length") ?? "0") || null;
  const tooBig: GuardError | null =
    len !== null && len > maxBytes ? (maxBytes === MAX_BYTES ? checkSize(len) : { status: 413, code: "TOO_LARGE", message: "This file is too large." }) : null;
  const sync = checkOrigin(req.headers, env) ?? tooBig;
  if (sync) return sync;
  if (env.DATABASE_URL) return checkCountersDb(ip, env);
  return checkRate(ip) ?? checkDaily(env);
}

export function errorJson(e: GuardError | { status: number; code: string; message: string }) {
  return Response.json({ error: { code: e.code, message: e.message } }, { status: e.status });
}
