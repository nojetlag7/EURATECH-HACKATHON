"use client";
/**
 * "Why this is here for you" on step cards, and "Your path in 3 lines" on Today.
 * Lines come from src/lib/personalise.ts (rules). On Today an optional AI pass may
 * reword and reorder them; it is checked, and skipped when a letter needs a person.
 */
import { useEffect, useMemo, useState } from "react";
import { Info, Sparkles, UserRound } from "lucide-react";
import type { PlanStep } from "@/lib/contracts";
import { facts } from "@/lib/content";
import { pathInThreeLines, personalise, whyForStep, type WhyField, type WhyLine } from "@/lib/personalise";
import { hasRedFlag, rewordLines, type PersonalOutcome } from "@/lib/ai/whyLines";
import { explainAvailable } from "@/lib/words/explain";
import { fetchRuntimeConfig } from "@/lib/upload";
import { useAppStore } from "@/store/useAppStore";
import { usePlan, useT } from "@/store/hooks";
import { cn } from "@/lib/cn";

export function usePersonalLines(): WhyLine[] {
  const profile = useAppStore((s) => s.profile);
  const steps = usePlan();
  return useMemo(() => (profile ? personalise(profile, steps, facts, { language: profile.language }) : []), [profile, steps]);
}

function useFieldLabels() {
  const t = useT();
  return (fields: WhyField[]) => [...new Set(fields.map((f) => t(`personal.field.${f}`)))].join(", ");
}

function LineMeta({ line }: { line: WhyLine }) {
  const t = useT();
  const labels = useFieldLabels();
  const cited = line.facts.map((id) => facts.find((f) => f.id === id)).filter((f) => !!f);
  return (
    <p className="mt-1 text-[13px] text-none">
      {t("personal.based", { fields: labels(line.fields) })}
      {cited.length > 0 && (
        <>
          {" · "}
          {t("personal.sources")}{" "}
          {cited.map((f, i) => (
            <span key={f.id}>
              {i > 0 && ", "}
              <a href={f.sourceUrl} target="_blank" rel="noopener noreferrer" className="underline decoration-brume underline-offset-2 hover:text-encre">
                {f.sourceLabel ?? f.id}
              </a>
            </span>
          ))}
        </>
      )}
    </p>
  );
}

/** On a step card: the lines that explain this step. Rules only. */
export function WhyForYou({ step, className }: { step: PlanStep; className?: string }) {
  const t = useT();
  const lines = whyForStep(usePersonalLines(), step.id);
  if (!lines.length) return null;
  return (
    <section className={cn("rounded-[var(--radius-card)] border border-brume bg-papier/60 p-4", className)} aria-label={t("personal.step")} data-testid="why-for-you">
      <h3 className="flex items-center gap-1.5 text-sm font-bold uppercase tracking-wide text-graphite">
        <UserRound size={15} aria-hidden /> {t("personal.step")}
      </h3>
      <ul className="mt-2 space-y-2">
        {lines.map((l) => (
          <li key={l.id}>
            <p className="text-[15px] text-nuit">{l.text}</p>
            <LineMeta line={l} />
          </li>
        ))}
      </ul>
    </section>
  );
}

/** On Today: the first three lines, optionally reworded by the AI layer. */
export function PathInThreeLines() {
  const t = useT();
  const all = usePersonalLines();
  const language = useAppStore((s) => s.profile?.language ?? "en");
  const letterSteps = useAppStore((s) => s.letterSteps);
  const issues = useAppStore((s) => s.issues);
  const top = useMemo(() => pathInThreeLines(all), [all]);
  const redFlag = hasRedFlag({ letterSteps, issues });
  const [outcome, setOutcome] = useState<PersonalOutcome | null>(null);
  const key = top.map((l) => l.id + l.text).join("|");

  useEffect(() => {
    let live = true;
    void (async () => {
      const cfg = redFlag ? null : await fetchRuntimeConfig().catch(() => null);
      const res = await rewordLines(top, { language, redFlag, aiAvailable: !redFlag && explainAvailable(cfg), knownFactIds: facts.map((f) => f.id) });
      if (live) setOutcome(res);
    })();
    return () => {
      live = false;
    };
    // key captures the lines; top itself is a new array on each render of the memo's inputs
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, language, redFlag]);

  if (!top.length) return null;
  const shown = outcome && outcome.lines.length ? outcome.lines : top;
  return (
    <section aria-labelledby="p3" className="rounded-[var(--radius-card)] border border-brume bg-white p-5" data-testid="path-in-3">
      <h2 id="p3" className="font-display text-xl font-bold">
        {t("personal.title")}
      </h2>
      <ol className="mt-3 space-y-3">
        {shown.map((l, i) => (
          <li key={l.id} className="flex gap-3">
            <span className="grid size-7 shrink-0 place-items-center rounded-full bg-encre font-display text-sm font-bold text-white">{i + 1}</span>
            <div className="min-w-0">
              <p className="text-[15px] text-nuit">{l.text}</p>
              <LineMeta line={l} />
            </div>
          </li>
        ))}
      </ol>
      {outcome?.source === "ai" && (
        <p className="mt-3 flex items-center gap-1.5 text-[13px] font-semibold text-warn">
          <Sparkles size={14} aria-hidden /> {t("personal.ai")}
        </p>
      )}
      {outcome?.reason === "off" && (
        <p role="status" className="mt-3 flex items-center gap-1.5 text-[13px] text-graphite" data-testid="ai-off">
          <Info size={14} className="text-encre" aria-hidden /> {t("words.aioff")}
        </p>
      )}
    </section>
  );
}
