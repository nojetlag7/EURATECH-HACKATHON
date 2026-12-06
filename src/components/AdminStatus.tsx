"use client";
import { useState } from "react";
import { CircleCheck, CircleX, CircleMinus, KeyRound, Loader2, RefreshCw } from "lucide-react";
import type { ConfigCheck } from "@/lib/server/config-status";
import { buttonVariants } from "./ui/button";
import { cn } from "@/lib/cn";

type Service = { ok: boolean; detail: string };
type Status = { ok: boolean; env: string; commit: string | null; config: ConfigCheck[]; services: Record<string, Service> };

function Row({ ok, optional, title, state, children }: { ok: boolean; optional?: boolean; title: string; state: string; children: React.ReactNode }) {
  const Icon = ok ? CircleCheck : optional ? CircleMinus : CircleX;
  return (
    <li className="flex gap-3 border-t border-brume px-4 py-3 first:border-t-0">
      <Icon size={20} className={cn("mt-0.5 shrink-0", ok ? "text-ok" : optional ? "text-none" : "text-bad")} aria-hidden />
      <div className="min-w-0">
        <p className="font-mono text-sm font-bold text-nuit">
          {title} <span className="font-sans font-normal text-graphite">· {state}</span>
        </p>
        <div className="text-sm text-graphite">{children}</div>
      </div>
    </li>
  );
}

/**
 * For the person who runs the site. The code is kept in this tab's memory only
 * and sent in a header, never in the address. Shows setting names, never values.
 */
export function AdminStatus() {
  const [code, setCode] = useState("");
  const [data, setData] = useState<Status | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);

  const load = async (probe: boolean, e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch(`/api/health${probe ? "?probe=ai" : ""}`, { headers: { authorization: `Bearer ${code}` }, cache: "no-store" });
      if (r.status === 404) return setMsg("The status page is not switched on: HEALTH_TOKEN is not set on the server.");
      const j = await r.json().catch(() => null);
      if (!r.ok) return setMsg(j?.error?.message ?? "The status could not be loaded.");
      setData(j as Status);
    } catch {
      setMsg("The status could not be loaded.");
    } finally {
      setBusy(false);
    }
  };

  if (!data)
    return (
      <form onSubmit={(e) => load(false, e)} className="max-w-md space-y-3 rounded-[var(--radius-card)] border border-brume bg-white p-5">
        <label htmlFor="status-code" className="block font-semibold text-nuit">
          Status code
        </label>
        <input
          id="status-code"
          type="password"
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full rounded-lg border-2 border-brume px-3 py-2.5 text-nuit outline-none focus:border-encre"
        />
        <button type="submit" disabled={!code || busy} className={cn(buttonVariants(), "disabled:opacity-50")}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <KeyRound size={16} aria-hidden />} Show status
        </button>
        {msg && (
          <p role="alert" className="font-semibold text-bad">
            {msg}
          </p>
        )}
      </form>
    );

  const missing = data.config.filter((c) => c.required && !c.ok);
  return (
    <div className="space-y-6">
      <div className={cn("rounded-[var(--radius-card)] border px-5 py-4", missing.length ? "border-bad/30 bg-bad-bg" : "border-ok/30 bg-ok-bg")}>
        <p className="font-display text-xl font-bold text-nuit">
          {missing.length ? `Configuration error: ${missing.map((c) => c.id).join(", ")} missing` : "Every required setting is present"}
        </p>
        <p className="mt-1 text-sm text-graphite">
          Environment: <span className="font-mono">{data.env}</span>
          {data.commit && (
            <>
              {" "}
              · commit <span className="font-mono">{data.commit}</span>
            </>
          )}
        </p>
        {missing.length > 0 && <p className="mt-2 text-sm text-nuit">People can still read documents on their device, but the AI steps say they are not set up until this is fixed.</p>}
      </div>

      <section>
        <h2 className="mb-2 font-display text-lg font-bold">Settings</h2>
        <ul className="overflow-hidden rounded-[var(--radius-card)] border border-brume bg-white">
          {data.config.map((c) => (
            <Row key={c.id} ok={c.ok} optional={!c.required} title={c.id} state={c.id === "DEMO_MODE" || c.id === "AI_TIER" ? "set, has no effect" : c.ok ? "present" : c.required ? "missing" : "not set (optional)"}>
              <p>{c.feature}</p>
              {!c.ok && <p className="mt-1 text-nuit">{c.fix}</p>}
            </Row>
          ))}
        </ul>
      </section>

      <section>
        <h2 className="mb-2 font-display text-lg font-bold">Live checks</h2>
        <ul className="overflow-hidden rounded-[var(--radius-card)] border border-brume bg-white">
          {Object.entries(data.services).map(([k, s]) => (
            <Row key={k} ok={s.ok} optional={k !== "ai" && k !== "aiModel"} title={k} state={s.ok ? "working" : "not working"}>
              <p className="font-mono text-xs">{s.detail}</p>
            </Row>
          ))}
        </ul>
        <button type="button" onClick={() => void load(true)} disabled={busy} className={cn(buttonVariants({ variant: "secondary" }), "mt-3 disabled:opacity-50")}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <RefreshCw size={16} aria-hidden />} Run again with a test AI call
        </button>
      </section>
    </div>
  );
}
