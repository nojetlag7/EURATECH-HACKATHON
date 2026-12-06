"use client";
/**
 * "Tell Cachet what happened". The person writes in their own words; the AI
 * (when enabled and consented) or the on-device reader sorts the words into
 * fixed fields; the person can change every field; the playbooks decide the
 * detour steps. A decision about the right to stay stops and hands off.
 */
import { useEffect, useMemo, useRef, useState } from "react";
import { ArrowLeft, Cpu, Route, Sparkles, X } from "lucide-react";
import { IssueDoc, IssueKind, IssueReason, type Issue, type PlanStep, type SituationReading } from "@/lib/contracts";
import { playbooks, facts } from "@/lib/content";
import { detourFor } from "@/lib/replan";
import { readSituation } from "@/lib/situation";
import { fetchRuntimeConfig } from "@/lib/upload";
import { pickCopy, useMode, usePlan, useT, useToday } from "@/store/hooks";
import { useAppStore } from "@/store/useAppStore";
import { buttonVariants } from "./ui/button";
import { Pictogram } from "./Pictogram";
import { HandOffBlock } from "./HandOffBlock";
import { cn } from "@/lib/cn";
import type { I18nKey } from "@/i18n";

type Source = "ai" | "local";

async function readWithAi(text: string, steps: { id: string; title: string }[]): Promise<SituationReading | null> {
  try {
    const cfg = await fetchRuntimeConfig();
    if (cfg.tier !== "paid" || !cfg.aiConfigured) return null;
    const res = await fetch("/api/situation", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ text, steps, consented: true }),
    });
    if (!res.ok) return null;
    const { reading } = (await res.json()) as { reading: SituationReading };
    return reading;
  } catch {
    return null;
  }
}

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button
      type="button"
      aria-pressed={on}
      onClick={onClick}
      className={cn(
        "min-h-9 rounded-full border-2 px-3 text-[14px] font-semibold transition-colors",
        on ? "border-encre bg-encre text-white" : "border-brume bg-white text-nuit hover:border-encre-clair",
      )}
    >
      {children}
    </button>
  );
}

export function ReportProblemSheet({ onClose, presetStepId }: { onClose: () => void; presetStepId?: string }) {
  const t = useT();
  const mode = useMode();
  const today = useToday();
  const steps = usePlan();
  const profile = useAppStore((s) => s.profile);
  const addIssue = useAppStore((s) => s.addIssue);
  const ref = useRef<HTMLDialogElement>(null);
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [reading, setReading] = useState<SituationReading | null>(null);
  const [source, setSource] = useState<Source>("local");

  // No close() in a cleanup: in development React runs effects twice, and the
  // close event would dismiss the sheet as soon as it opens.
  useEffect(() => {
    const d = ref.current;
    if (d && !d.open) d.showModal();
  }, []);

  const candidates = useMemo(() => steps.filter((s) => s.origin !== "recovery" && s.status !== "done" && !s.infoOnly), [steps]);

  const understand = async (words: string) => {
    if (words.trim().length < 3) return;
    setBusy(true);
    const ids = candidates.map((s) => s.id);
    const local = readSituation(words, ids);
    const consented = !!profile?.consentedToUploadsOn;
    const ai = consented && !local.legalDecision ? await readWithAi(words, candidates.map((s) => ({ id: s.id, title: pickCopy(s.title, "standard") }))) : null;
    const r = ai ?? local;
    setSource(ai ? "ai" : "local");
    setReading({ ...r, stepId: r.stepId ?? presetStepId ?? null });
    setBusy(false);
  };

  const stalled = reading?.stepId ? steps.find((s) => s.id === reading.stepId) : undefined;
  const preview: PlanStep[] = useMemo(() => {
    if (!reading || !stalled || !profile) return [];
    const issue: Issue = { id: "preview", stepId: stalled.id, kind: reading.kind, doc: reading.doc ?? undefined, reason: reading.reason, createdOn: today, source };
    return detourFor(issue, stalled, playbooks, profile, facts);
  }, [reading, stalled, profile, today, source]);

  const apply = () => {
    if (!reading || !stalled) return;
    const id = Math.random().toString(36).slice(2, 8);
    addIssue({ id, stepId: stalled.id, kind: reading.kind, doc: reading.doc ?? undefined, reason: reading.reason, note: text.slice(0, 2000) || undefined, createdOn: today, source });
    onClose();
  };

  const set = (p: Partial<SituationReading>) => setReading((r) => (r ? { ...r, ...p } : r));
  const examples: I18nKey[] = ["report.ex1", "report.ex2", "report.ex3", "report.ex4"];

  return (
    <dialog
      ref={ref}
      onClose={onClose}
      aria-labelledby="report-title"
      className="m-0 mt-auto max-h-[92dvh] w-full max-w-none overflow-y-auto rounded-t-3xl bg-white p-0 backdrop:bg-nuit/60 sm:m-auto sm:max-w-xl sm:rounded-3xl"
    >
      <div className="p-6 sm:p-8">
        <div className="flex items-start justify-between gap-3">
          <div className="grid size-12 place-items-center rounded-2xl bg-or/20 ring-4 ring-or/10">
            <Route className="text-nuit" aria-hidden />
          </div>
          <button type="button" onClick={onClose} aria-label={t("report.cancel")} className={buttonVariants({ variant: "ghost", size: "icon" })}>
            <X aria-hidden />
          </button>
        </div>
        <h2 id="report-title" className="mt-3 font-display text-2xl font-extrabold">
          {t("report.title")}
        </h2>

        {!reading ? (
          <>
            <p className="mt-2 text-[16px] text-graphite">{t("report.lead")}</p>
            <label htmlFor="report-text" className="sr-only">
              {t("report.title")}
            </label>
            <textarea
              id="report-text"
              value={text}
              onChange={(e) => setText(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && (e.metaKey || e.ctrlKey)) void understand(text);
              }}
              rows={4}
              maxLength={1200}
              placeholder={t("report.placeholder")}
              className="mt-4 w-full resize-none rounded-2xl border-2 border-brume bg-papier p-4 text-[16px] text-nuit outline-none transition-colors focus:border-encre focus:bg-white"
            />
            <div className="mt-3 flex flex-wrap gap-2">
              {examples.map((k) => (
                <button
                  key={k}
                  type="button"
                  onClick={() => setText(t(k))}
                  className="min-h-9 rounded-full border border-dashed border-encre-clair bg-white px-3 text-[13px] font-semibold text-encre hover:bg-encre/5"
                >
                  {t(k)}
                </button>
              ))}
            </div>
            <p className="mt-4 text-[13px] text-graphite">{t("report.private")}</p>
            <button type="button" disabled={busy || text.trim().length < 3} onClick={() => void understand(text)} className={cn(buttonVariants({ size: "lg" }), "mt-4 w-full")}>
              <Sparkles size={18} aria-hidden /> {busy ? t("report.reading") : t("report.read")}
            </button>
          </>
        ) : reading.legalDecision ? (
          <div className="mt-4 space-y-4">
            <p className="rounded-2xl border-2 border-rouge/30 bg-rouge/5 p-4 text-[16px] font-semibold text-nuit">{t("report.legal")}</p>
            <HandOffBlock />
            <button type="button" onClick={() => setReading(null)} className={buttonVariants({ variant: "secondary" })}>
              <ArrowLeft size={16} aria-hidden /> {t("report.back")}
            </button>
          </div>
        ) : (
          <div className="mt-4 space-y-5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="font-display text-lg font-extrabold">{t("report.understood")}</p>
              <span className="inline-flex items-center gap-1.5 rounded-full bg-papier px-2.5 py-1 text-[12px] font-semibold text-graphite">
                {source === "ai" ? <Sparkles size={12} aria-hidden /> : <Cpu size={12} aria-hidden />}
                {source === "ai" ? t("report.by.ai") : t("report.by.local")}
              </span>
            </div>
            <p className="-mt-3 text-[14px] text-graphite">{t("report.fix")}</p>

            <fieldset>
              <legend className="mb-2 text-[13px] font-bold uppercase tracking-wide text-graphite">{t("report.step")}</legend>
              <select
                value={reading.stepId ?? ""}
                onChange={(e) => set({ stepId: e.target.value || null })}
                className="min-h-11 w-full rounded-xl border-2 border-brume bg-white px-3 text-[15px] font-semibold text-nuit focus:border-encre"
              >
                <option value="">{t("report.pickstep")}</option>
                {candidates.map((s) => (
                  <option key={s.id} value={s.id}>
                    {pickCopy(s.title, "standard")}
                  </option>
                ))}
              </select>
            </fieldset>

            <fieldset>
              <legend className="mb-2 text-[13px] font-bold uppercase tracking-wide text-graphite">{t("report.kind")}</legend>
              <div className="flex flex-wrap gap-2">
                {IssueKind.options.map((k) => (
                  <Chip key={k} on={reading.kind === k} onClick={() => set({ kind: k })}>
                    {t(`kind.${k}` as I18nKey)}
                  </Chip>
                ))}
              </div>
            </fieldset>

            {reading.kind === "doc_rejected" && (
              <>
                <fieldset>
                  <legend className="mb-2 text-[13px] font-bold uppercase tracking-wide text-graphite">{t("report.doc")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {IssueDoc.options.map((d) => (
                      <Chip key={d} on={reading.doc === d} onClick={() => set({ doc: d })}>
                        {t(`doc.${d}` as I18nKey)}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
                <fieldset>
                  <legend className="mb-2 text-[13px] font-bold uppercase tracking-wide text-graphite">{t("report.reason")}</legend>
                  <div className="flex flex-wrap gap-2">
                    {IssueReason.options.map((r) => (
                      <Chip key={r} on={reading.reason === r} onClick={() => set({ reason: r })}>
                        {t(`reason.${r}` as I18nKey)}
                      </Chip>
                    ))}
                  </div>
                </fieldset>
              </>
            )}

            {preview.length > 0 && (
              <div className="rounded-2xl border-2 border-dashed border-or bg-or/5 p-4">
                <p className="mb-3 flex items-center gap-2 text-[13px] font-bold uppercase tracking-wide text-nuit">
                  <Route size={14} aria-hidden /> {t("report.preview")}
                </p>
                <ol className="space-y-2">
                  {preview.map((s, i) => (
                    <li key={s.id} className="anim-slide-right flex items-center gap-3" style={{ animationDelay: `${i * 70}ms` }}>
                      <span className="grid size-9 shrink-0 place-items-center rounded-full bg-or font-display text-sm font-extrabold text-nuit">{i + 1}</span>
                      <Pictogram name={s.icon} size={28} />
                      <span className="text-[15px] font-semibold text-nuit">{pickCopy(s.title, mode)}</span>
                    </li>
                  ))}
                  {stalled && (
                    <li className="flex items-center gap-3 opacity-70">
                      <span className="grid size-9 shrink-0 place-items-center rounded-full border-2 border-dashed border-brume text-sm">→</span>
                      <Pictogram name={stalled.icon} size={28} />
                      <span className="text-[15px] font-semibold text-graphite">{pickCopy(stalled.title, mode)}</span>
                    </li>
                  )}
                </ol>
              </div>
            )}

            <div className="flex flex-col-reverse gap-2 sm:flex-row">
              <button type="button" onClick={() => setReading(null)} className={buttonVariants({ variant: "secondary", size: "lg" })}>
                <ArrowLeft size={16} aria-hidden /> {t("report.back")}
              </button>
              <button type="button" disabled={!stalled || !preview.length} onClick={apply} className={cn(buttonVariants({ size: "lg" }), "flex-1")}>
                <Route size={18} aria-hidden /> {t("report.apply")}
              </button>
            </div>
          </div>
        )}
      </div>
    </dialog>
  );
}

/** The entry card: "Something went wrong?" */
export function ReportProblemCard({ presetStepId, compact }: { presetStepId?: string; compact?: boolean }) {
  const t = useT();
  const [open, setOpen] = useState(false);
  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={cn(
          "press press-white group flex w-full items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-or bg-white text-left",
          compact ? "p-3" : "p-4",
        )}
      >
        <span className="grid size-11 shrink-0 place-items-center rounded-2xl bg-or/20 transition-transform group-hover:rotate-[-6deg]">
          <Route className="text-nuit" size={20} aria-hidden />
        </span>
        <span className="min-w-0">
          <span className="block font-display text-[17px] font-extrabold text-nuit">{t("report.cta")}</span>
          {!compact && <span className="block text-[14px] text-graphite">{t("report.cta.d")}</span>}
        </span>
      </button>
      {open && <ReportProblemSheet onClose={() => setOpen(false)} presetStepId={presetStepId} />}
    </>
  );
}
