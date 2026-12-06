"use client";
import { Suspense, use, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import Link from "next/link";
import { Upload, Sparkles, RefreshCw, ChevronDown, ExternalLink, Quote, Pencil, ShieldAlert, Loader2, CircleCheckBig } from "lucide-react";
import { packs, ruleMessages } from "@/lib/content";
import { evaluate, requiredSlots } from "@/lib/engine/evaluate";
import { samplesFor, sampleManifest } from "@/lib/engine/cache";
import { useAppStore } from "@/store/useAppStore";
import { useT, useToday } from "@/store/hooks";
import { extractFile, extractSample, type UploadError } from "@/lib/upload";
import { ReadingFacts, ReadErrorBox, progressLabel, type ProgressState } from "@/components/ReadingPanel";
import type { DocumentSlot, Extraction, Report, RuleResult, Verdict } from "@/lib/contracts";
import { Pictogram } from "@/components/Pictogram";
import { StatusChip } from "@/components/Chips";
import { ConsentSheet } from "@/components/ConsentSheet";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatChecked } from "@/lib/facts";
import { MIN_CONFIDENCE } from "@/lib/engine/checks";
import { listFits } from "@/lib/engine/categories";

function ExtractionPreview({ slot, ex, verdict, onChange }: { slot: DocumentSlot; ex: Extraction; verdict?: Verdict; onChange: (e: Extraction) => void }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  const low = Object.entries(ex.fields).filter(([k, f]) => !ex.corrected.includes(k) && (f.confidence < MIN_CONFIDENCE || ex.unreadableFields.includes(k))).length;
  return (
    <div className="border-t border-brume">
      <button type="button" onClick={() => setOpen(!open)} aria-expanded={open} className="flex min-h-11 w-full items-center justify-between gap-2 px-4 text-sm font-semibold text-encre">
        <span className="inline-flex items-center gap-1.5">
          <Pencil size={14} aria-hidden /> {t("check.read")}
          {low > 0 && <span className="rounded-full bg-none-bg px-2 py-0.5 text-xs text-nuit">{low} ?</span>}
        </span>
        <ChevronDown size={16} className={cn("transition-transform", open && "rotate-180")} aria-hidden />
      </button>
      {open && (
        <div className="anim-rise space-y-2 px-4 pb-4">
          <ReadingFacts ex={ex} verdict={verdict} />
          {Object.entries(ex.fields).map(([k, f]) => {
            const weak = !ex.corrected.includes(k) && (f.confidence < MIN_CONFIDENCE || ex.unreadableFields.includes(k));
            return (
              <label key={k} className="block">
                <span className="flex items-center justify-between text-xs font-semibold text-graphite">
                  {k.replace(/_/g, " ")}
                  <span className={cn(weak ? "text-bad" : "text-none")}>{ex.corrected.includes(k) ? t("check.corrected") : `${Math.round(f.confidence * 100)} / 100`}</span>
                </span>
                <input
                  value={f.value ?? ""}
                  onChange={(e) =>
                    onChange({
                      ...ex,
                      fields: { ...ex.fields, [k]: { value: e.target.value || null, confidence: f.confidence } },
                      corrected: [...new Set([...ex.corrected, k])],
                      unreadableFields: ex.unreadableFields.filter((x) => x !== k),
                    })
                  }
                  className={cn("mt-1 h-10 w-full rounded-lg border-2 px-2.5 font-mono text-sm text-nuit outline-none focus:border-encre", weak ? "border-bad/40 bg-bad-bg/40" : "border-brume")}
                  aria-label={`${slot.label}: ${k.replace(/_/g, " ")}`}
                />
              </label>
            );
          })}
        </div>
      )}
    </div>
  );
}

function EvidenceCompare({ r }: { r: RuleResult }) {
  const t = useT();
  if (!r.evidence.length) return null;
  return (
    <div className="mt-3 grid gap-2 sm:grid-cols-2">
      {r.evidence.map((e, i) => (
        <div key={i} className="contents">
          <div className="rounded-lg border border-brume bg-papier px-3 py-2">
            <div className="text-xs font-semibold text-none">{e.label}</div>
            <div className="font-mono text-sm font-bold text-nuit">{e.value ?? "—"}</div>
          </div>
          {e.compareTo !== undefined && (
            <div className="rounded-lg border border-brume bg-papier px-3 py-2">
              <div className="flex justify-between text-xs font-semibold text-none">
                <span>{e.compareLabel}</span>
                {e.score !== undefined && <span>{t("check.match", { n: Math.round(e.score * 100) })}</span>}
              </div>
              <div className="font-mono text-sm font-bold text-nuit">{e.compareTo ?? "—"}</div>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function RuleMeta({ r }: { r: RuleResult }) {
  const t = useT();
  const jur = r.jurisdiction === "FR" ? t("jur.FR") : r.jurisdiction === "FR-59" ? t("jur.FR-59") : r.jurisdiction ? t("jur.dept", { code: r.jurisdiction.slice(3) }) : null;
  const who = r.appliesTo?.map((c) => t(`cat.${c}`)).join(", ");
  return (
    <div className="mt-3 flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-none">
      {r.ruleVersion !== undefined && !r.ruleId.startsWith("missing:") && <span>{t("check.rule", { id: r.ruleId, v: r.ruleVersion })}</span>}
      {jur && <span>· {jur}</span>}
      {who && <span>· {t("check.for", { who })}</span>}
      <a href={r.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1 font-semibold text-encre hover:underline">
        · {r.sourceLabel ?? new URL(r.sourceUrl).hostname} · {t("source.checked", { date: formatChecked(r.checkedOn) })} <ExternalLink size={11} aria-hidden />
      </a>
    </div>
  );
}

function ResultItem({ r, slots, i }: { r: RuleResult; slots: DocumentSlot[]; i: number }) {
  const t = useT();
  return (
    <li
      className={cn(
        "anim-rise rounded-[var(--radius-card)] border bg-white p-4 sm:p-5",
        r.verdict === "RED" ? "border-bad/30" : r.verdict === "GREY" ? "border-none/30" : r.verdict === "AMBER" ? "border-warn/30" : "border-brume",
      )}
      style={{ animationDelay: `${Math.min(i, 10) * 50}ms` }}
    >
      <div className="flex flex-wrap items-center gap-2">
        <StatusChip verdict={r.verdict} />
        <span className="text-xs font-semibold text-graphite">{slots.find((s) => s.id === r.slot)?.label}</span>
        {r.toReverify && <span className="rounded-full bg-warn-bg px-2 py-0.5 text-xs font-bold text-warn">{t("check.reverify")}</span>}
      </div>
      <h3 className="mt-2 font-display text-lg font-bold">{r.label}</h3>
      <p className="mt-1 text-graphite">{r.message}</p>
      {r.howToFix && r.verdict !== "GREEN" && (
        <p className="mt-2 rounded-lg bg-papier px-3 py-2 text-[15px] text-nuit">
          <span className="font-bold">{t("check.fix")}: </span>
          {r.howToFix}
        </p>
      )}
      {r.quote && (
        <p className="mt-2 flex gap-2 text-sm italic text-graphite">
          <Quote size={14} className="mt-0.5 shrink-0 text-encre" aria-hidden /> {r.quote}
        </p>
      )}
      {r.verdict !== "GREEN" && <EvidenceCompare r={r} />}
      <RuleMeta r={r} />
    </li>
  );
}

/**
 * The report keeps three things apart: what the AI read, which fixed rules passed,
 * and what to review. It never reads as an approval: the authority decides.
 */
function ReportCard({ report, slots, extractions }: { report: Report; slots: DocumentSlot[]; extractions: Record<string, Extraction> }) {
  const t = useT();
  const order = { RED: 0, GREY: 1, AMBER: 2, GREEN: 3 };
  const attention = report.results.filter((r) => r.verdict !== "GREEN").sort((a, b) => order[a.verdict] - order[b.verdict]);
  const passed = report.results.filter((r) => r.verdict === "GREEN");
  const ok = report.noBlockingIssues;
  const checkedSlots = slots.filter((s) => report.results.some((r) => r.slot === s.id));
  return (
    <section aria-labelledby="report" className="space-y-5" aria-live="polite">
      <div className={cn("anim-rise flex items-start gap-4 rounded-2xl p-5 sm:p-6", ok ? "bg-ok-bg" : "bg-bad-bg")}>
        {ok ? <CircleCheckBig size={32} className="shrink-0 text-ok" aria-hidden /> : <ShieldAlert size={32} className="shrink-0 text-bad" aria-hidden />}
        <div>
          <h2 id="report" className={cn("font-display text-xl font-extrabold sm:text-2xl", ok ? "text-ok" : "text-bad")}>
            {ok ? t("check.banner.ok", { n: report.reviewCount }) : t("check.banner.bad", { red: report.counts.RED, grey: report.counts.GREY })}
          </h2>
          <div className="mt-3 flex flex-wrap gap-2">
            {(["GREEN", "AMBER", "RED", "GREY"] as const).map((v) => (
              <span key={v} className="inline-flex items-center gap-1">
                <StatusChip verdict={v} />
                <span className="font-bold text-nuit">× {report.counts[v]}</span>
              </span>
            ))}
          </div>
          <p className="mt-3 text-[15px] text-nuit" data-testid="not-decision">
            {t("check.notdecision", { v: report.packVersion ?? 1, authority: report.authority ?? t("check.authority.default") })}
          </p>
        </div>
      </div>

      <div>
        <h3 className="font-display text-xl font-bold">{t("check.attention", { n: attention.length })}</h3>
        {attention.length ? (
          <ul className="mt-3 space-y-3">
            {attention.map((r, i) => (
              <ResultItem key={r.ruleId} r={r} slots={slots} i={i} />
            ))}
          </ul>
        ) : (
          <p className="mt-2 text-graphite">{t("check.attention.none")}</p>
        )}
      </div>

      {passed.length > 0 && (
        <details className="rounded-[var(--radius-card)] border border-brume bg-white p-4" open={passed.length <= 4}>
          <summary className="cursor-pointer font-display text-lg font-bold text-nuit">{t("check.passed", { n: passed.length })}</summary>
          <ul className="mt-3 space-y-3">
            {passed.map((r, i) => (
              <ResultItem key={r.ruleId} r={r} slots={slots} i={i} />
            ))}
          </ul>
        </details>
      )}

      <div className="rounded-[var(--radius-card)] border border-brume bg-white p-4">
        <h3 className="font-display text-lg font-bold">{t("check.readsum.title")}</h3>
        <p className="mt-1 text-[15px] text-graphite">{t("check.readsum.d")}</p>
        <ul className="mt-3 space-y-1.5 text-[15px]">
          {checkedSlots.map((s) => {
            const ex = extractions[s.id];
            const keys = ex ? Object.keys(ex.fields) : [];
            const unclear = ex ? keys.filter((k) => !ex.corrected.includes(k) && (ex.fields[k].confidence < MIN_CONFIDENCE || ex.unreadableFields.includes(k))).length : 0;
            return (
              <li key={s.id} className="flex flex-wrap gap-x-2">
                <span className="font-semibold text-nuit">{s.label}:</span>
                <span className="text-graphite">{ex ? t("check.readsum.line", { n: keys.length, c: ex.corrected.length, u: unclear }) : t("check.readsum.missing")}</span>
              </li>
            );
          })}
        </ul>
      </div>

      <details className="rounded-[var(--radius-card)] border border-brume bg-white p-4">
        <summary className="cursor-pointer font-semibold text-nuit">{t("check.notchecked")}</summary>
        <ul className="mt-3 list-inside list-disc space-y-1 text-graphite">
          {report.notChecked.map((n) => (
            <li key={n}>{n}</li>
          ))}
        </ul>
      </details>
    </section>
  );
}

function CheckInner({ packId }: { packId: string }) {
  const t = useT();
  const today = useToday();
  const params = useSearchParams();
  const slotFilter = params.get("slots")?.split(",").filter(Boolean);
  const pack = packs[packId];
  const profile = useAppStore((s) => s.profile)!;
  const patch = useAppStore((s) => s.patchProfile);
  const stored = useAppStore((s) => s.extractions[packId]);
  const extractions = useMemo(() => stored ?? {}, [stored]);
  const setExtraction = useAppStore((s) => s.setExtraction);
  const report = useAppStore((s) => s.reports[packId]);
  const setReport = useAppStore((s) => s.setReport);
  const [busy, setBusy] = useState<Record<string, boolean>>({});
  const [progress, setProgress] = useState<Record<string, ProgressState | undefined>>({});
  const [errors, setErrors] = useState<Record<string, UploadError | undefined>>({});
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [stale, setStale] = useState(false);
  const fileRefs = useRef<Record<string, HTMLInputElement | null>>({});
  const reportRef = useRef<HTMLDivElement>(null);

  if (!pack) return <p className="py-10 text-center text-graphite">{t("check.unknown")}</p>;
  if (profile.journey === "refugee-first-steps") return <p className="py-10 text-center text-graphite">{t("letter.refugee")}</p>;

  const slots = requiredSlots(pack, profile, slotFilter);
  const allSlots = pack.slots.filter((s) => !slotFilter || slotFilter.includes(s.id));

  async function loadSet(set: "first" | "fixed") {
    setErrors({});
    const entries = samplesFor(packId, set).filter((s) => slots.some((x) => x.id === s.slot));
    setBusy(Object.fromEntries(entries.map((e) => [e.slot, true])));
    // One after the other: the reader runs on this device and shows its progress.
    for (const e of entries) {
      try {
        const ex = await extractSample(e.fileName, pack.slots.find((s) => s.id === e.slot)!.docType, (p) => setProgress((x) => ({ ...x, [e.slot]: p })));
        setExtraction(packId, e.slot, ex);
      } catch (err) {
        setErrors((x) => ({ ...x, [e.slot]: err as UploadError }));
      } finally {
        setBusy((b) => ({ ...b, [e.slot]: false }));
        setProgress((x) => ({ ...x, [e.slot]: undefined }));
      }
    }
    setStale(true);
  }

  async function upload(slot: DocumentSlot, file: File) {
    setBusy((b) => ({ ...b, [slot.id]: true }));
    setErrors((x) => ({ ...x, [slot.id]: undefined }));
    try {
      const ex = await extractFile(file, slot.docType, !!profile.consentedToUploadsOn, (p) => setProgress((x) => ({ ...x, [slot.id]: p })));
      setExtraction(packId, slot.id, ex);
      setStale(true);
    } catch (err) {
      setErrors((x) => ({ ...x, [slot.id]: err as UploadError }));
    } finally {
      setBusy((b) => ({ ...b, [slot.id]: false }));
      setProgress((x) => ({ ...x, [slot.id]: undefined }));
    }
  }

  function pickFile(slotId: string) {
    if (!profile.consentedToUploadsOn) setConsentFor(slotId);
    else fileRefs.current[slotId]?.click();
  }

  function run() {
    const r = evaluate(pack, profile, extractions, today, ruleMessages, slotFilter);
    setReport(packId, r);
    setStale(false);
    setTimeout(() => reportRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }), 50);
  }

  const loaded = slots.filter((s) => extractions[s.id]).length;

  return (
    <div className="space-y-6">
      <header>
        <p className="text-sm font-semibold text-encre">{t("check.title")}</p>
        <h1 className="mt-1 font-display text-3xl font-extrabold sm:text-4xl">{pack.title}</h1>
        <p className="mt-2 max-w-2xl text-lg text-graphite">{t("check.sub")}</p>
      </header>

      {!listFits(pack.appliesTo, profile.journey) && (
        <p role="note" className="rounded-[var(--radius-card)] border border-warn/25 bg-warn-bg px-4 py-3 font-semibold text-warn">
          {t("check.notforyou", { who: pack.appliesTo.map((c) => t(`cat.${c}`)).join(", ") })}
        </p>
      )}

      <p className="text-[15px] text-graphite">{t("check.samples")}</p>
      <div className="-mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={() => void loadSet("first")} className={buttonVariants({ variant: "secondary" })}>
          <Sparkles size={16} aria-hidden /> {t("check.useFirst")}
        </button>
        <button type="button" onClick={() => void loadSet("fixed")} className={buttonVariants({ variant: "secondary" })}>
          <RefreshCw size={16} aria-hidden /> {t("check.useFixed")}
        </button>
      </div>

      <ul className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {allSlots.map((slot) => {
          const required = slots.some((s) => s.id === slot.id);
          const ex = extractions[slot.id];
          const res = report?.results.filter((r) => r.slot === slot.id) ?? [];
          const worst = (["RED", "GREY", "AMBER", "GREEN"] as const).find((v) => res.some((r) => r.verdict === v));
          return (
            <li key={slot.id} className={cn("flex flex-col overflow-hidden rounded-[var(--radius-card)] border bg-white", required ? "border-brume" : "border-dashed border-brume opacity-60")}>
              <div className="relative flex items-start gap-3 p-4">
                <div className="relative shrink-0">
                  {ex?.fileName && sampleManifest.some((m) => m.fileName === ex.fileName) ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img src={`/samples/${ex.fileName}`} alt="" className="h-16 w-12 rounded border border-brume object-cover object-top" />
                  ) : (
                    <div className="grid h-16 w-12 place-items-center rounded border border-dashed border-brume bg-papier">
                      <Pictogram name={slot.icon} size={30} />
                    </div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <h2 className="font-display text-[17px] font-bold leading-tight">{slot.label}</h2>
                  <p className="mt-0.5 truncate text-sm text-graphite">{ex?.fileName ?? (required ? slot.hint ?? t("check.missing") : t("check.optional"))}</p>
                  {worst && !stale && <StatusChip verdict={worst} className="mt-2" />}
                </div>
                {busy[slot.id] && <Loader2 size={20} className="absolute right-3 top-3 animate-spin text-encre" aria-hidden />}
              </div>
              {busy[slot.id] && (
                <p className="mx-4 mb-3 text-sm font-semibold text-encre" aria-live="polite">
                  {progressLabel(t, progress[slot.id])}
                </p>
              )}
              {errors[slot.id] && (
                <div className="mx-4 mb-3">
                  <ReadErrorBox err={errors[slot.id]!} onRetry={() => pickFile(slot.id)} />
                </div>
              )}
              {ex?.aiUnavailable && !busy[slot.id] && <p className="mx-4 mb-3 rounded-lg bg-warn-bg px-3 py-2 text-sm text-nuit">{t("read.aiMissing")}</p>}
              {required && (
                <div className="mt-auto px-4 pb-4">
                  <input
                    ref={(el) => {
                      fileRefs.current[slot.id] = el;
                    }}
                    type="file"
                    accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
                    className="sr-only"
                    tabIndex={-1}
                    aria-hidden="true"
                    onChange={(e) => {
                      const f = e.target.files?.[0];
                      if (f) void upload(slot, f);
                      e.target.value = "";
                    }}
                  />
                  <button
                    type="button"
                    disabled={busy[slot.id]}
                    onClick={() => pickFile(slot.id)}
                    className={cn(buttonVariants({ variant: "secondary", size: "sm" }), "w-full")}
                  >
                    <Upload size={14} aria-hidden /> {ex ? t("check.replace") : t("check.upload")}
                  </button>
                </div>
              )}
              {ex && required && (
                <ExtractionPreview
                  slot={slot}
                  ex={ex}
                  verdict={stale ? undefined : worst}
                  onChange={(e) => {
                    setExtraction(packId, slot.id, e);
                    setStale(true);
                  }}
                />
              )}
            </li>
          );
        })}
      </ul>

      <div className="sticky bottom-20 z-10 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-brume bg-white/95 p-3 pl-5 shadow-[0_20px_40px_-24px_rgba(14,16,51,.5)] backdrop-blur lg:bottom-4">
        <span className="font-semibold text-nuit">
          {loaded} / {slots.length}
        </span>
        <button type="button" onClick={run} className={buttonVariants({ size: "lg" })}>
          {t("check.run")}
        </button>
      </div>

      <div ref={reportRef} className="scroll-mt-24">
        {report && !stale && <ReportCard report={report} slots={pack.slots} extractions={extractions as Record<string, Extraction>} />}
      </div>

      <p className="text-sm text-none">
        <Link href={`/app/step/${pack.stepId}`} className="font-semibold text-encre hover:underline">
          ← {t("nav.path")}
        </Link>
      </p>

      {consentFor && (
        <ConsentSheet
          onClose={() => setConsentFor(null)}
          onSamples={() => {
            setConsentFor(null);
            void loadSet("first");
          }}
          onAccept={() => {
            patch({ consentedToUploadsOn: today });
            const id = consentFor;
            setConsentFor(null);
            setTimeout(() => fileRefs.current[id]?.click(), 50);
          }}
        />
      )}
    </div>
  );
}

export default function CheckPage({ params }: { params: Promise<{ packId: string }> }) {
  const { packId } = use(params);
  return (
    <Suspense>
      <CheckInner packId={packId} />
    </Suspense>
  );
}
