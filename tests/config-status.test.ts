import { describe, expect, it } from "vitest";
import { configStatus, configReady } from "@/lib/server/config-status";
import { tokenOk } from "@/lib/server/token";

describe("admin configuration status", () => {
  it("a server with no AI key is a configuration error that names what is missing", () => {
    const c = configStatus({ DAILY_REQUEST_CAP: "300" });
    expect(configReady(c)).toBe(false);
    expect(c.filter((x) => x.required && !x.ok).map((x) => x.id)).toEqual(["GEMINI_API_KEY", "AI_MODEL"]);
  });
  it("key and model are enough to be ready; the rest is optional", () => {
    expect(configReady(configStatus({ GEMINI_API_KEY: "k", AI_MODEL: "m" }))).toBe(true);
  });
  it("never returns a setting's value", () => {
    const secret = "sk-this-must-not-appear-anywhere-123456";
    const out = JSON.stringify(configStatus({ GEMINI_API_KEY: secret, AI_MODEL: secret, DATABASE_URL: secret, HEALTH_TOKEN: secret, COUNTER_SALT: secret }));
    expect(out).not.toContain(secret);
  });
  it("flags the old test-mode settings that are no longer read", () => {
    const ids = configStatus({ GEMINI_API_KEY: "k", AI_MODEL: "m", DEMO_MODE: "true", AI_TIER: "free" }).filter((c) => !c.ok).map((c) => c.id);
    expect(ids).toEqual(expect.arrayContaining(["DEMO_MODE", "AI_TIER"]));
  });
  it("asks for a salt when the database is set", () => {
    expect(configStatus({ DATABASE_URL: "x" }).find((c) => c.id === "COUNTER_SALT")!.ok).toBe(false);
    expect(configStatus({ DATABASE_URL: "x", COUNTER_SALT: "a-long-random-salt-value" }).find((c) => c.id === "COUNTER_SALT")!.ok).toBe(true);
  });
});

describe("status token", () => {
  const t = "a".repeat(32);
  it("needs the exact token, and a configured one of 24 characters or more", () => {
    expect(tokenOk(t, t)).toBe(true);
    expect(tokenOk(t.slice(1), t)).toBe(false);
    expect(tokenOk(null, t)).toBe(false);
    expect(tokenOk("short", "short")).toBe(false);
  });
});
