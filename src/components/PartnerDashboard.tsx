"use client";
import { useState } from "react";
import { KeyRound, Loader2, Lock, Trash2, Unlock } from "lucide-react";
import { EnquiryFields, Sealed, unseal } from "@/lib/enquiry/seal";
import { listings } from "@/lib/services/data";
import { PARTNER_STATUSES, pipelineCounts } from "@/lib/services/listings";
import { buttonVariants } from "./ui/button";
import { cn } from "@/lib/cn";

type Data = {
  database: boolean;
  referrals: { listingId: string; month: string; count: number }[];
  enquiries: { id: string; createdAt: string; expiresAt: string; payload: string }[];
};
type Opened = Record<string, EnquiryFields | "unreadable">;

const STATUS_LABEL: Record<(typeof PARTNER_STATUSES)[number], string> = {
  none: "Public or non-profit, no partnership",
  prospect: "Prospect",
  in_discussion: "In discussion",
  pilot: "Pilot",
  active: "Signed / active",
  inactive: "Inactive",
};

const day = (iso: string) => new Date(iso).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric" });

/**
 * For the person who runs Cachet. The code is kept in this tab only. The
 * private key is read here to open enquiries and is never sent anywhere.
 */
export function PartnerDashboard() {
  const [code, setCode] = useState("");
  const [data, setData] = useState<Data | null>(null);
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [keyText, setKeyText] = useState("");
  const [opened, setOpened] = useState<Opened>({});
  const pipeline = pipelineCounts(listings);
  const names = Object.fromEntries(listings.map((l) => [l.id, l.name]));

  const load = async (e?: React.FormEvent) => {
    e?.preventDefault();
    setBusy(true);
    setMsg("");
    try {
      const r = await fetch("/api/partners/dashboard", { headers: { "x-dashboard-token": code } });
      if (r.status === 404) return setMsg("The dashboard is not switched on for this site: PARTNER_DASHBOARD_TOKEN is not set on the server.");
      const j = await r.json().catch(() => null);
      if (!r.ok) return setMsg(j?.error?.message ?? "The dashboard could not be loaded.");
      setData(j as Data);
    } catch {
      setMsg("The dashboard could not be loaded.");
    } finally {
      setBusy(false);
    }
  };

  const openAll = async () => {
    if (!data) return;
    let jwk: JsonWebKey;
    try {
      jwk = JSON.parse(keyText);
    } catch {
      return setMsg("That is not a key file. Paste the whole content of the private key file.");
    }
    const out: Opened = {};
    for (const en of data.enquiries) {
      try {
        const sealed = Sealed.parse(JSON.parse(en.payload));
        out[en.id] = EnquiryFields.parse(JSON.parse(await unseal(jwk, sealed)));
      } catch {
        out[en.id] = "unreadable";
      }
    }
    setOpened(out);
    setMsg("");
  };

  const remove = async (id: string) => {
    if (!window.confirm("Delete this enquiry for good? It cannot be brought back.")) return;
    const r = await fetch(`/api/partners/dashboard?${new URLSearchParams({ id })}`, { method: "DELETE", headers: { "x-dashboard-token": code } });
    if (r.ok) setData((d) => (d ? { ...d, enquiries: d.enquiries.filter((x) => x.id !== id) } : d));
    else setMsg("The enquiry could not be deleted.");
  };

  if (!data)
    return (
      <form onSubmit={load} className="max-w-md space-y-3 rounded-[var(--radius-card)] border border-brume bg-white p-5">
        <label htmlFor="dash-code" className="block font-semibold text-nuit">
          Dashboard code
        </label>
        <input
          id="dash-code"
          type="password"
          autoComplete="off"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          className="w-full rounded-lg border-2 border-brume px-3 py-2.5 text-nuit outline-none focus:border-encre"
        />
        <button type="submit" disabled={!code || busy} className={cn(buttonVariants(), "disabled:opacity-50")}>
          {busy ? <Loader2 size={16} className="animate-spin" aria-hidden /> : <KeyRound size={16} aria-hidden />} Open the dashboard
        </button>
        {msg && (
          <p role="alert" className="font-semibold text-bad">
            {msg}
          </p>
        )}
      </form>
    );

  const months = [...new Set(data.referrals.map((r) => r.month))].sort((a, b) => b.localeCompare(a));
  const ids = [...new Set(data.referrals.map((r) => r.listingId))];

  return (
    <div className="space-y-8">
      {!data.database && <p className="rounded-lg border-2 border-warn bg-warn-bg p-3 text-nuit">DATABASE_URL is not set: there are no counts or enquiries to show.</p>}

      <section aria-labelledby="dash-pipeline">
        <h2 id="dash-pipeline">Partnership pipeline</h2>
        <p>From content/services.json. Only pilots and signed partners are shown in the app.</p>
        <table className="mt-3 w-full border-collapse overflow-hidden rounded-lg bg-white text-left text-base">
          <tbody>
            {(Object.keys(pipeline) as (keyof typeof pipeline)[]).map((k) => (
              <tr key={k} className="border-b border-brume">
                <th scope="row" className="px-3 py-2 font-semibold text-nuit">
                  {STATUS_LABEL[k]}
                </th>
                <td className="px-3 py-2 tabular-nums">{pipeline[k]}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </section>

      <section aria-labelledby="dash-visits">
        <h2 id="dash-visits">Counted visits, by month</h2>
        {data.referrals.length === 0 ? (
          <p className="rounded-lg border border-dashed border-brume bg-white/60 p-4">
            No visits counted yet. A visit is counted only for a listing with a commercial link, and only when the person agrees.
          </p>
        ) : (
          <div className="overflow-x-auto">
            <table className="mt-3 w-full border-collapse bg-white text-left text-base">
              <thead>
                <tr className="border-b border-brume">
                  <th scope="col" className="px-3 py-2">
                    Listing
                  </th>
                  {months.map((m) => (
                    <th key={m} scope="col" className="px-3 py-2 tabular-nums">
                      {m}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {ids.map((id) => (
                  <tr key={id} className="border-b border-brume">
                    <th scope="row" className="px-3 py-2 font-semibold text-nuit">
                      {names[id] ?? id}
                    </th>
                    {months.map((m) => (
                      <td key={m} className="px-3 py-2 tabular-nums">
                        {data.referrals.find((r) => r.listingId === id && r.month === m)?.count ?? 0}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      <section aria-labelledby="dash-enq">
        <h2 id="dash-enq">Enquiries ({data.enquiries.length})</h2>
        {data.enquiries.length === 0 ? (
          <p className="rounded-lg border border-dashed border-brume bg-white/60 p-4">No enquiries yet.</p>
        ) : (
          <>
            <label htmlFor="dash-key" className="mt-3 block font-semibold text-nuit">
              Private key, to open them here
            </label>
            <p className="text-sm">Paste the content of the key file made by scripts/enquiry-keys.ts. It stays in this tab and is never sent.</p>
            <textarea
              id="dash-key"
              value={keyText}
              onChange={(e) => setKeyText(e.target.value)}
              rows={3}
              spellCheck={false}
              className="mt-1 w-full rounded-lg border-2 border-brume bg-white px-3 py-2 font-mono text-xs text-nuit outline-none focus:border-encre"
            />
            <button type="button" onClick={openAll} disabled={!keyText} className={cn(buttonVariants({ variant: "secondary" }), "mt-2 disabled:opacity-50")}>
              <Unlock size={16} aria-hidden /> Open enquiries
            </button>
            <ul className="mt-4 space-y-3">
              {data.enquiries.map((en) => {
                const o = opened[en.id];
                return (
                  <li key={en.id} className="rounded-lg border border-brume bg-white p-4 [&]:list-none">
                    <p className="text-sm">
                      Received {day(en.createdAt)} · deleted on {day(en.expiresAt)} · ref <code>{en.id.slice(0, 8)}</code>
                    </p>
                    {!o ? (
                      <p className="mt-1 flex items-center gap-2 text-nuit">
                        <Lock size={16} aria-hidden /> Locked
                      </p>
                    ) : o === "unreadable" ? (
                      <p className="mt-1 font-semibold text-bad">This key does not open this enquiry.</p>
                    ) : (
                      <dl className="mt-2 grid gap-x-4 gap-y-1 text-base sm:grid-cols-[10rem_1fr]">
                        <dt className="font-semibold">Organisation</dt>
                        <dd>
                          {o.orgName} ({o.orgType})
                        </dd>
                        <dt className="font-semibold">Contact</dt>
                        <dd>
                          {o.contactName}
                          {o.role ? `, ${o.role}` : ""} · {o.email}
                        </dd>
                        <dt className="font-semibold">Interest</dt>
                        <dd>{o.interest}</dd>
                        <dt className="font-semibold">Message</dt>
                        <dd className="whitespace-pre-wrap">{o.message}</dd>
                      </dl>
                    )}
                    <button type="button" onClick={() => remove(en.id)} className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "mt-3 text-bad")}>
                      <Trash2 size={14} aria-hidden /> Delete
                    </button>
                  </li>
                );
              })}
            </ul>
          </>
        )}
      </section>
      {msg && (
        <p role="alert" className="font-semibold text-bad">
          {msg}
        </p>
      )}
    </div>
  );
}
