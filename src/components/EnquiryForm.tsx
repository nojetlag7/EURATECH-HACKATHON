"use client";
import { useEffect, useState } from "react";
import { Copy, Loader2, Send } from "lucide-react";
import { EnquiryFields, enquiryText, seal } from "@/lib/enquiry/seal";
import { buttonVariants } from "./ui/button";
import { cn } from "@/lib/cn";

type Config = { enabled: true; publicKey: JsonWebKey } | { enabled: false; missing: string[] };
type Phase = { s: "idle" } | { s: "sending" } | { s: "sent"; ref: string } | { s: "error"; message: string };

const ORG_TYPES = [
  ["university", "University or school"],
  ["employer", "Employer"],
  ["association", "Association"],
  ["public_body", "Public body or local service"],
  ["service_provider", "Company with a service for newcomers"],
  ["other", "Other"],
] as const;
const INTERESTS = [
  ["pilot", "A pilot for the people we welcome"],
  ["listing", "Being listed in Services"],
  ["other", "Something else"],
] as const;

const field = "mt-1 w-full rounded-lg border-2 border-brume bg-white px-3 py-2.5 text-nuit outline-none focus:border-encre";

/**
 * Enquiry from an organisation. The text is checked and sealed here with the
 * operator's public key, then sent. If the site cannot receive it, the form
 * says why and keeps everything typed, with a button to copy it.
 */
export function EnquiryForm() {
  const [config, setConfig] = useState<Config | null>(null);
  const [v, setV] = useState({ orgName: "", orgType: "", contactName: "", email: "", role: "", interest: "", message: "" });
  const [consent, setConsent] = useState(false);
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [phase, setPhase] = useState<Phase>({ s: "idle" });
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    fetch("/api/enquiry")
      .then((r) => r.json())
      .then((j: Config) => setConfig(j))
      .catch(() => setConfig({ enabled: false, missing: [] }));
  }, []);

  const set = (k: keyof typeof v) => (e: React.ChangeEvent<HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement>) => setV((o) => ({ ...o, [k]: e.target.value }));

  const plain = () =>
    [`Organisation: ${v.orgName}`, `Type: ${v.orgType}`, `Contact: ${v.contactName}`, `Email: ${v.email}`, `Role: ${v.role}`, `Interest: ${v.interest}`, "", v.message].join("\n");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plain());
      setCopied(true);
    } catch {
      setCopied(false);
    }
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = EnquiryFields.safeParse({ ...v, role: v.role || undefined, sentAt: new Date().toISOString() });
    const errs: Record<string, string> = {};
    if (!parsed.success) for (const i of parsed.error.issues) errs[String(i.path[0])] ??= MESSAGES[String(i.path[0])] ?? "Check this field.";
    if (!consent) errs.consent = "Tick this box so we can keep your details to answer you.";
    setErrors(errs);
    if (Object.keys(errs).length || !parsed.success) {
      const first = Object.keys(errs)[0];
      document.getElementById(`enq-${first}`)?.focus();
      return;
    }
    if (!config?.enabled) return;
    setPhase({ s: "sending" });
    try {
      const sealed = await seal(config.publicKey, enquiryText(parsed.data));
      const r = await fetch("/api/enquiry", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sealed, consent: true }) });
      const j = await r.json().catch(() => null);
      if (!r.ok) throw new Error(j?.error?.message ?? "The enquiry could not be sent.");
      setPhase({ s: "sent", ref: j.ref });
    } catch (err) {
      setPhase({ s: "error", message: (err as Error).message });
    }
  };

  if (phase.s === "sent")
    return (
      <div role="status" className="rounded-[var(--radius-card)] border-2 border-ok bg-ok-bg p-5 text-nuit">
        <p className="font-display text-xl font-bold">Enquiry sent.</p>
        <p className="mt-1">
          Reference <code>{phase.ref}</code>. There is no automatic reply: the person who runs Alouette reads enquiries and answers by email.
        </p>
      </div>
    );

  const err = (k: string) =>
    errors[k] ? (
      <span id={`enq-${k}-err`} className="mt-1 block text-sm font-semibold text-bad">
        {errors[k]}
      </span>
    ) : null;
  const a11y = (k: string) => ({ id: `enq-${k}`, "aria-invalid": !!errors[k] || undefined, "aria-describedby": errors[k] ? `enq-${k}-err` : undefined });

  return (
    <form onSubmit={submit} noValidate className="space-y-4 rounded-[var(--radius-card)] border border-brume bg-white p-5 not-prose">
      {config && !config.enabled && (
        <div role="note" className="rounded-lg border-2 border-warn bg-warn-bg p-3 text-sm text-nuit">
          <p className="font-semibold">This site cannot receive enquiries yet.</p>
          <p className="mt-1">
            You can still fill in the form: nothing is lost, and you can copy your enquiry to send it another way.
            {config.missing.length > 0 && <> Missing on the server: {config.missing.map((m) => <code key={m}>{m}</code>).reduce((a, b) => <>{a}, {b}</>)}.</>}
          </p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2">
        <label className="block">
          <span className="font-semibold text-nuit">Organisation</span>
          <input {...a11y("orgName")} value={v.orgName} onChange={set("orgName")} autoComplete="organization" maxLength={120} className={field} />
          {err("orgName")}
        </label>
        <label className="block">
          <span className="font-semibold text-nuit">Type of organisation</span>
          <select {...a11y("orgType")} value={v.orgType} onChange={set("orgType")} className={field}>
            <option value="">Choose…</option>
            {ORG_TYPES.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {err("orgType")}
        </label>
        <label className="block">
          <span className="font-semibold text-nuit">Your name</span>
          <input {...a11y("contactName")} value={v.contactName} onChange={set("contactName")} autoComplete="name" maxLength={120} className={field} />
          {err("contactName")}
        </label>
        <label className="block">
          <span className="font-semibold text-nuit">Work email</span>
          <input {...a11y("email")} type="email" value={v.email} onChange={set("email")} autoComplete="email" maxLength={160} className={field} />
          {err("email")}
        </label>
        <label className="block">
          <span className="font-semibold text-nuit">Your role (optional)</span>
          <input {...a11y("role")} value={v.role} onChange={set("role")} autoComplete="organization-title" maxLength={120} className={field} />
        </label>
        <label className="block">
          <span className="font-semibold text-nuit">You are interested in</span>
          <select {...a11y("interest")} value={v.interest} onChange={set("interest")} className={field}>
            <option value="">Choose…</option>
            {INTERESTS.map(([k, l]) => (
              <option key={k} value={k}>
                {l}
              </option>
            ))}
          </select>
          {err("interest")}
        </label>
      </div>
      <label className="block">
        <span className="font-semibold text-nuit">Your message</span>
        <span className="block text-sm text-graphite">Please do not include anyone&apos;s personal situation or documents.</span>
        <textarea {...a11y("message")} value={v.message} onChange={set("message")} rows={5} maxLength={2000} className={field} />
        {err("message")}
      </label>
      <label className="flex items-start gap-3">
        <input
          id="enq-consent"
          type="checkbox"
          checked={consent}
          onChange={(e) => setConsent(e.target.checked)}
          aria-invalid={!!errors.consent || undefined}
          aria-describedby={errors.consent ? "enq-consent-err" : undefined}
          className="mt-1 size-5 accent-[var(--color-encre)]"
        />
        <span className="text-graphite">
          I agree that Alouette keeps these details for up to 12 months to answer this enquiry. They are locked in this browser before sending, so the site&apos;s server stores them but cannot read them.
          {err("consent")}
        </span>
      </label>
      {phase.s === "error" && (
        <p role="alert" className="rounded-lg bg-bad-bg p-3 font-semibold text-bad">
          {phase.message} Your text is still in the form.
        </p>
      )}
      <div className="flex flex-wrap gap-2">
        <button type="submit" disabled={!config?.enabled || phase.s === "sending"} className={cn(buttonVariants({ size: "lg" }), "disabled:opacity-50")}>
          {phase.s === "sending" ? <Loader2 size={18} className="animate-spin" aria-hidden /> : <Send size={18} aria-hidden />} Send enquiry
        </button>
        <button type="button" onClick={copy} className={buttonVariants({ variant: "secondary", size: "lg" })}>
          <Copy size={18} aria-hidden /> {copied ? "Copied" : "Copy my enquiry"}
        </button>
      </div>
    </form>
  );
}

const MESSAGES: Record<string, string> = {
  orgName: "Give the organisation's name.",
  orgType: "Choose a type of organisation.",
  contactName: "Give your name.",
  email: "Give an email address we can answer to.",
  interest: "Choose what you are interested in.",
  message: "Write a message of at least 10 characters.",
};
