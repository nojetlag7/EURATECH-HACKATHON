import { beforeEach, describe, expect, it } from "vitest";
import { _resetGuard, checkDaily, checkOrigin, checkRate, checkSize, checkConsent, checkTileRate, PER_MINUTE } from "@/lib/guard";
import { sampleManifest } from "@/lib/engine/cache";

const h = (o: Record<string, string>) => new Headers(o);
beforeEach(() => _resetGuard());

describe("guard", () => {
  it("origin must match ALLOWED_ORIGIN; localhost only in development", () => {
    const env = { ALLOWED_ORIGIN: "https://cachet.example", NODE_ENV: "production" };
    expect(checkOrigin(h({ origin: "https://cachet.example" }), env)).toBeNull();
    expect(checkOrigin(h({ origin: "https://evil.example" }), env)?.code).toBe("FORBIDDEN_ORIGIN");
    expect(checkOrigin(h({ origin: "http://localhost:3000" }), env)?.code).toBe("FORBIDDEN_ORIGIN");
    expect(checkOrigin(h({ origin: "http://localhost:3000" }), { NODE_ENV: "development" })).toBeNull();
    expect(checkOrigin(h({}), env)?.code).toBe("FORBIDDEN_ORIGIN");
    // Same host as the request: preview deployments work without listing them.
    expect(checkOrigin(h({ origin: "https://cachet-abc123.vercel.app", "x-forwarded-host": "cachet-abc123.vercel.app" }), env)).toBeNull();
    expect(checkOrigin(h({ origin: "https://evil.example", "x-forwarded-host": "cachet-abc123.vercel.app" }), env)?.code).toBe("FORBIDDEN_ORIGIN");
    expect(checkOrigin(h({ origin: "http://cachet-abc123.vercel.app", host: "cachet-abc123.vercel.app" }), env)?.code).toBe("FORBIDDEN_ORIGIN");
    // A same-origin GET carries no Origin; the browser's fetch metadata says where it came from.
    expect(checkOrigin(h({ "sec-fetch-site": "same-origin" }), env)).toBeNull();
    expect(checkOrigin(h({ "sec-fetch-site": "cross-site" }), env)?.code).toBe("FORBIDDEN_ORIGIN");
  });
  it("20 requests a minute per IP", () => {
    for (let i = 0; i < PER_MINUTE; i++) expect(checkRate("1.2.3.4", 1000)).toBeNull();
    expect(checkRate("1.2.3.4", 1000)?.code).toBe("RATE_LIMITED");
    expect(checkRate("5.6.7.8", 1000)).toBeNull();
    expect(checkRate("1.2.3.4", 62_000)).toBeNull();
  });
  it("body over 8 MB is TOO_LARGE", () => {
    expect(checkSize(9 * 1024 * 1024)?.code).toBe("TOO_LARGE");
    expect(checkSize(1024)).toBeNull();
  });
  it("daily cap", () => {
    const env = { DAILY_REQUEST_CAP: "2" };
    expect(checkDaily(env)).toBeNull();
    expect(checkDaily(env)).toBeNull();
    expect(checkDaily(env)?.code).toBe("RATE_LIMITED");
  });
  it("free tier accepts sample hashes only; paid needs consent", () => {
    const sample = sampleManifest[0].hash;
    const other = "a".repeat(64);
    expect(checkConsent(sample, false)).toBeNull();
    expect(checkConsent(other, false)?.code).toBe("CONSENT_REQUIRED");
    expect(checkConsent(other, true)).toBeNull();
  });
});

describe("map tile limit", () => {
  it("allows a burst of tiles, then stops one address for the rest of the minute only", () => {
    for (let i = 0; i < 240; i++) expect(checkTileRate("9.9.9.9", 1000)).toBeNull();
    expect(checkTileRate("9.9.9.9", 1000)?.status).toBe(429);
    expect(checkTileRate("8.8.8.8", 1000)).toBeNull();
    expect(checkTileRate("9.9.9.9", 62_000)).toBeNull();
  });
});
