/**
 * Which server settings are present, for the admin status page. Reads names
 * and lengths only: no value ever leaves this function.
 */

export type ConfigCheck = {
  id: string;
  /** What breaks for people when this is missing. */
  feature: string;
  required: boolean;
  ok: boolean;
  /** What an administrator should do. Empty when ok. */
  fix: string;
};

type Env = Record<string, string | undefined>;

const set = (env: Env, k: string) => !!env[k] && env[k]!.trim() !== "";

export function configStatus(env: Env): ConfigCheck[] {
  const checks: ConfigCheck[] = [
    {
      id: "GEMINI_API_KEY",
      feature: "AI field extraction, letter explanations, Ask Alouette answers",
      required: true,
      ok: set(env, "GEMINI_API_KEY"),
      fix: "Add a Google AI Studio key as GEMINI_API_KEY in the server environment (Vercel: Settings → Environment Variables, Production). Never in client code.",
    },
    {
      id: "AI_MODEL",
      feature: "Which Gemini model the server calls",
      required: true,
      ok: set(env, "AI_MODEL"),
      fix: "Set AI_MODEL to a Gemini model id your key can use, then redeploy.",
    },
    {
      id: "DATABASE_URL",
      feature: "Shared rate counters across server instances; backups",
      required: false,
      ok: set(env, "DATABASE_URL"),
      fix: "Optional. Without it, rate counters are kept per instance in memory.",
    },
    {
      id: "COUNTER_SALT",
      feature: "Salting of IP hashes in rate counters",
      required: false,
      ok: !set(env, "DATABASE_URL") || (env.COUNTER_SALT ?? "").length >= 16,
      fix: "With DATABASE_URL set, add COUNTER_SALT (16 characters or more, random).",
    },
    {
      id: "AWS_*",
      feature: "Move to another device (encrypted backups)",
      required: false,
      ok: set(env, "AWS_ENDPOINT_URL_S3") && set(env, "AWS_ACCESS_KEY_ID") && set(env, "AWS_SECRET_ACCESS_KEY"),
      fix: "Optional. Add the Neon Object Storage AWS_* variables to turn on backups.",
    },
    {
      id: "HEALTH_TOKEN",
      feature: "This status page",
      required: false,
      ok: (env.HEALTH_TOKEN ?? "").length >= 24,
      fix: "Use 24 characters or more.",
    },
  ];
  for (const old of ["DEMO_MODE", "AI_TIER"]) {
    if (set(env, old))
      checks.push({
        id: old,
        feature: "Nothing: this setting is no longer read",
        required: false,
        ok: false,
        fix: `Remove ${old} from the environment to avoid confusion. It has no effect.`,
      });
  }
  return checks;
}

/** True when every required setting is present. */
export function configReady(checks: ConfigCheck[]): boolean {
  return checks.every((c) => !c.required || c.ok);
}
