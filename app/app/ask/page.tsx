"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import {
  ArrowRight,
  Brain,
  ClipboardCheck,
  ExternalLink,
  Globe,
  Landmark,
  FileText,
  ListPlus,
  MapPin,
  Loader2,
  MapPinned,
  MessageSquarePlus,
  PhoneCall,
  RotateCcw,
  Sparkles,
  Trash2,
  UserRound,
} from "lucide-react";
import { CONVERSATION_DAYS, useAppStore, type ChatMessage } from "@/store/useAppStore";
import { pickCopy, useMode, usePlan, useT } from "@/store/hooks";
import { allSteps, glossary, journeys, packs } from "@/lib/content";
import { getFact, toShown } from "@/lib/facts";
import { retrieve, snippetsById, type RetrieveContext, type Snippet } from "@/lib/assistant/retrieve";
import { ASSISTANT_LANGS, followUpsFor, redFlagQuestion } from "@/lib/assistant/answer";
import { requestAiAnswer, requestGeneralAnswer } from "@/lib/assistant/request";
import { classify, usesSearch } from "@/lib/assistant/classify";
import { summarisePlan, type PlanSummary } from "@/lib/assistant/context";
import { topicById } from "@/lib/assistant/topics";
import { actionsFor, type ActionCard } from "@/lib/assistant/actions";
import { proposalsFor, type Proposal } from "@/lib/assistant/tools";
import { canBeTask } from "@/lib/assistant/tasks";
import { startersFor } from "@/lib/assistant/starters";
import { medicalAdviceQuestion } from "@/lib/safety/medical";
import { redactSensitive } from "@/lib/safety/sensitive";
import { listingById } from "@/lib/services/data";
import { relationOf } from "@/lib/services/listings";
import { fetchRuntimeConfig } from "@/lib/upload";
import { explainAvailable } from "@/lib/words/explain";
import { countryName } from "@/lib/countries";
import { EqStatusChip, SourceChip } from "@/components/Chips";
import { HandOffBlock } from "@/components/HandOffBlock";
import { ConsentSheet } from "@/components/ConsentSheet";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import type { Profile } from "@/lib/contracts";

const newId = () => `m-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;

/** The categories offered as one-tap questions on an empty conversation. */
const CATS = ["admin", "health", "housing", "money", "work", "education", "tax", "transport", "family", "everyday", "emergency"] as const;

function contextOf(p: Profile | null, useProfile: boolean, plan: PlanSummary | undefined): RetrieveContext {
  if (!p || !useProfile) return { locale: p?.language ?? "en" };
  return { journey: p.journey, nationality: p.nationality === "ZZ" ? undefined : p.nationality, locale: p.language, plan };
}

/** One piece of the answer, drawn from the registry or from the person's own plan. */
function SnippetView({ s }: { s: Snippet }) {
  const t = useT();
  const mode = useMode();
  const plan = usePlan();
  const lang = useAppStore((st) => st.profile?.language ?? "en");
  if (s.kind === "topic") {
    const topic = topicById(s.ref);
    if (!topic) return null;
    return (
      <li className="rounded-xl border-l-4 border-encre bg-papier p-4">
        <p className="text-sm font-semibold text-none">
          {t(`ask.cat.${topic.category}`)} · {t("ask.kind.topic")}
        </p>
        <p className="mt-0.5 font-display text-lg font-bold text-nuit">{topic.title[lang]}</p>
        <p className="mt-1 text-[15px] text-graphite">{topic.text[lang]}</p>
        {topic.sourceUrl && (
          <a href={topic.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-encre hover:underline">
            {t("ask.official", { site: topic.sourceLabel ?? "" })} <ExternalLink size={13} aria-hidden />
          </a>
        )}
      </li>
    );
  }
  if (s.kind === "mine") {
    return (
      <li className="rounded-xl border border-encre/30 bg-white p-4">
        <p className="flex items-center gap-1.5 text-sm font-semibold text-encre">
          <UserRound size={14} aria-hidden /> {t("ask.kind.mine")}
        </p>
        <p className="mt-1 text-[15px] text-nuit">{s.text}</p>
      </li>
    );
  }
  if (s.kind === "term") {
    const term = glossary.find((g) => g.id === s.ref);
    if (!term) return null;
    return (
      <li className="rounded-xl bg-papier p-4">
        <p className="text-sm font-semibold text-none">{t("ask.kind.term")}</p>
        <p className="mt-0.5 font-display text-lg font-bold text-nuit">{term.fr}</p>
        <p className="mt-1 text-[15px] text-graphite">{pickCopy(term.plain, mode)}</p>
        <Link href={`/app/words?q=${encodeURIComponent(term.fr)}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-encre hover:underline">
          {t("ask.open.words")} <ArrowRight size={14} aria-hidden />
        </Link>
      </li>
    );
  }
  if (s.kind === "compare" || s.kind === "nocompare" || s.kind === "country-docs") {
    return (
      <li className="rounded-xl bg-papier p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-none">{t(s.kind === "country-docs" ? "ask.kind.docs" : "ask.kind.compare")}</p>
          {s.status && <EqStatusChip status={s.status} />}
        </div>
        <p className="mt-1 text-[15px] text-nuit">{s.text}</p>
        {s.sourceUrl && (
          <a href={s.sourceUrl} target="_blank" rel="noopener noreferrer" className="mt-2 inline-block text-sm font-semibold text-encre hover:underline">
            {t("ask.source")}
          </a>
        )}
      </li>
    );
  }
  if (s.kind === "step") {
    const step = allSteps().find((x) => x.id === s.ref);
    if (!step) return null;
    const inPlan = plan.find((p) => p.id === step.id);
    return (
      <li className="rounded-xl bg-papier p-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm font-semibold text-none">{t(inPlan ? "ask.kind.step.yours" : "ask.kind.step")}</p>
          {inPlan && <span className="rounded-full bg-white px-2.5 py-0.5 text-xs font-semibold text-graphite">{t(`task.status.${inPlan.status}`)}</span>}
        </div>
        <p className="mt-0.5 font-display text-lg font-bold text-nuit">{pickCopy(step.title, mode)}</p>
        <p className="mt-1 text-[15px] text-graphite">{pickCopy(step.why, mode)}</p>
        <Link href={`/app/step/${step.id}`} className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-encre hover:underline">
          {t("ask.open.step")} <ArrowRight size={14} aria-hidden />
        </Link>
      </li>
    );
  }
  const f = getFact(s.ref);
  if (!f) return null;
  return (
    <li className="rounded-xl bg-papier p-4">
      <p className="text-sm font-semibold text-none">{t("ask.kind.fact")}</p>
      <p className="mt-1 text-[15px] text-nuit">{f.statement}</p>
      <div className="mt-2">
        <SourceChip fact={toShown(f)} />
      </div>
    </li>
  );
}

/** What the person can do next, chosen by fixed rules from the answer's sources. */
function ActionCards({ cards }: { cards: ActionCard[] }) {
  const t = useT();
  const mode = useMode();
  if (!cards.length) return null;
  const base = "group flex min-h-14 items-center gap-3 rounded-xl border-2 border-brume bg-white p-3 text-left hover:border-encre";
  return (
    <div>
      <p className="text-sm font-bold uppercase tracking-wide text-none">{t("ask.actions")}</p>
      <ul className="mt-2 grid gap-2 sm:grid-cols-2">
        {cards.map((c) => {
          if (c.kind === "emergency")
            return (
              <li key="emergency" className="sm:col-span-2">
                <p className="flex items-center gap-3 rounded-xl border-2 border-bad bg-bad-bg p-3 font-semibold text-bad">
                  <PhoneCall size={20} aria-hidden /> {t("ask.action.emergency")}
                </p>
              </li>
            );
          if (c.kind === "letter" || c.kind === "town" || c.kind === "setup") {
            const href = c.kind === "letter" ? "/app/letter" : c.kind === "town" ? "/app/map" : "/start";
            const Icon = c.kind === "letter" ? FileText : c.kind === "town" ? MapPin : ListPlus;
            return (
              <li key={c.kind}>
                <Link href={href} className={base}>
                  <Icon size={18} className="shrink-0 text-encre" aria-hidden />
                  <span>
                    <span className="block text-xs font-semibold text-none">{t(`ask.action.${c.kind}.sub`)}</span>
                    <span className="font-semibold text-nuit">{t(`ask.action.${c.kind}`)}</span>
                  </span>
                </Link>
              </li>
            );
          }
          if (c.kind === "step") {
            const s = allSteps().find((x) => x.id === c.stepId);
            if (!s) return null;
            return (
              <li key={`step-${c.stepId}`}>
                <Link href={`/app/step/${c.stepId}`} className={base}>
                  <ArrowRight size={18} className="shrink-0 text-encre" aria-hidden />
                  <span>
                    <span className="block text-xs font-semibold text-none">{t("ask.action.step")}</span>
                    <span className="font-semibold text-nuit">{pickCopy(s.title, mode)}</span>
                  </span>
                </Link>
              </li>
            );
          }
          if (c.kind === "map")
            return (
              <li key={`map-${c.cat}`}>
                <Link href={`/app/map?cat=${c.cat}`} className={base}>
                  <MapPinned size={18} className="shrink-0 text-encre" aria-hidden />
                  <span>
                    <span className="block text-xs font-semibold text-none">{t("ask.action.map")}</span>
                    <span className="font-semibold text-nuit">{t(`map.cat.${c.cat}` as Parameters<typeof t>[0])}</span>
                  </span>
                </Link>
              </li>
            );
          if (c.kind === "check")
            return (
              <li key={`check-${c.packId}`}>
                <Link href={`/app/check/${c.packId}`} className={base}>
                  <ClipboardCheck size={18} className="shrink-0 text-encre" aria-hidden />
                  <span>
                    <span className="block text-xs font-semibold text-none">{t("ask.action.check")}</span>
                    <span className="font-semibold text-nuit">{packs[c.packId]?.title}</span>
                  </span>
                </Link>
              </li>
            );
          const l = listingById(c.listingId);
          if (!l) return null;
          return (
            <li key={`svc-${c.listingId}`}>
              {c.external ? (
                <a href={l.url} target="_blank" rel="noopener noreferrer" className={base}>
                  <ExternalLink size={18} className="shrink-0 text-encre" aria-hidden />
                  <span>
                    <span className="block text-xs font-semibold text-none">
                      {t("ask.action.site")} · {t(`services.kind.${l.kind}`)}
                    </span>
                    <span className="font-semibold text-nuit">{l.name}</span>
                    <span className="block text-xs text-graphite">
                      {t(`services.rel.${relationOf(l)}`)}. {t(`services.disclose.${l.commercial.type}`)}
                    </span>
                    <span className="sr-only"> {t("services.newtab")}</span>
                  </span>
                </a>
              ) : (
                <Link href="/app/services" className={base}>
                  <ExternalLink size={18} className="shrink-0 text-encre" aria-hidden />
                  <span className="font-semibold text-nuit">{l.name}</span>
                </Link>
              )}
            </li>
          );
        })}
      </ul>
    </div>
  );
}

const proposalKey = (p: Proposal) => (p.kind === "addTask" ? p.taskId : `${p.stepId}:${p.status}`);

/** Changes Cachet suggests to the plan. Nothing changes until the person presses the button. */
function ProposalCards({ proposals }: { proposals: Proposal[] }) {
  const t = useT();
  const mode = useMode();
  const plan = usePlan();
  const lang = useAppStore((st) => st.profile?.language ?? "en");
  const addTask = useAppStore((st) => st.addTask);
  const setStepStatus = useAppStore((st) => st.setStepStatus);
  const [changed, setChanged] = useState<string[]>([]);
  if (!proposals.length) return null;
  return (
    <div className="rounded-xl border-2 border-dashed border-encre/40 bg-white p-4">
      <p className="text-sm font-bold uppercase tracking-wide text-none">{t("ask.prop.title")}</p>
      <ul className="mt-2 space-y-3">
        {proposals.map((p) => {
          if (p.kind === "addTask") {
            const topic = topicById(p.topicId);
            if (!canBeTask(topic)) return null;
            const inPlan = plan.some((s) => s.id === p.taskId);
            return (
              <li key={p.taskId}>
                <p className="text-[15px] text-nuit">{t("ask.prop.add", { title: topic.task[lang] })}</p>
                {inPlan ? (
                  <p role="status" className="mt-2 flex flex-wrap items-center gap-3 text-sm font-semibold text-good">
                    {t("ask.prop.added")}
                    <Link href={`/app/step/${p.taskId}`} className="text-encre hover:underline">
                      {t("ask.prop.open")} →
                    </Link>
                  </p>
                ) : (
                  <button type="button" onClick={() => addTask(p.topicId)} className={cn(buttonVariants({ size: "sm" }), "mt-2")}>
                    <ListPlus size={15} aria-hidden /> {t("ask.prop.add.btn")}
                  </button>
                )}
              </li>
            );
          }
          const step = plan.find((s) => s.id === p.stepId);
          if (!step) return null;
          const key = `${p.stepId}:${p.status}`;
          const done = changed.includes(key) || step.status === p.status;
          return (
            <li key={key}>
              <p className="text-[15px] text-nuit">{t(p.status === "done" ? "ask.prop.done" : "ask.prop.blocked", { title: pickCopy(step.title, mode) })}</p>
              {done ? (
                <p role="status" className="mt-2 text-sm font-semibold text-good">
                  {t("ask.prop.changed")}{" "}
                  <Link href={`/app/step/${p.stepId}`} className="text-encre hover:underline">
                    {t("ask.open.step")} →
                  </Link>
                </p>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    setStepStatus(p.stepId, p.status);
                    setChanged((c) => [...c, key]);
                  }}
                  className={cn(buttonVariants({ size: "sm" }), "mt-2")}
                >
                  {t("ask.prop.yes")}
                </button>
              )}
            </li>
          );
        })}
      </ul>
      <p className="mt-2 text-xs text-none">{t("ask.prop.note")}</p>
    </div>
  );
}

function FollowUps({ items, onAsk }: { items: string[]; onAsk: (q: string) => void }) {
  const t = useT();
  if (!items.length) return null;
  return (
    <div>
      <p className="text-sm font-semibold text-none">{t("ask.followups")}</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {items.map((f) => (
          <li key={f}>
            <button type="button" onClick={() => onAsk(f)} className="min-h-10 rounded-full border border-brume bg-white px-3 text-left text-[15px] font-semibold text-nuit hover:border-encre">
              {f}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function AnswerView({ m, ctx, onAsk, onAi, onRetry, aiState }: {
  m: ChatMessage;
  ctx: RetrieveContext;
  onAsk: (q: string) => void;
  onAi: () => void;
  onRetry: () => void;
  aiState: "unknown" | "off" | "needs-consent" | "on";
}) {
  const t = useT();
  const mode = useMode();
  const plan = usePlan();
  const profile = useAppStore((st) => st.profile);
  const snippets = useMemo(() => (m.question ? snippetsById(m.question, ctx, m.snippetIds) : []), [m.question, ctx, m.snippetIds]);
  const cards = useMemo(
    () => actionsFor(snippets, ctx.journey, plan.map((p) => p.id), 4, { question: m.question, hasProfile: !!profile, hasTown: !!profile?.city }),
    [snippets, ctx.journey, plan, m.question, profile],
  );
  // Proposals only use the plan when the person lets Ask Cachet AI use it (ctx.plan is set then).
  const proposals = useMemo(
    () => (m.question && ctx.plan ? proposalsFor(m.question, snippets, { plan: plan.map((p) => ({ id: p.id, status: p.status, title: pickCopy(p.title, mode) })) }) : []),
    [m.question, ctx.plan, snippets, plan, mode],
  );
  // A proposal stays on screen once shown, so the person sees "Added" or "Changed" after
  // their click (recomputed against the new plan, it would simply vanish).
  const [shown, setShown] = useState<Proposal[]>([]);
  const fresh = proposals.filter((p) => !shown.some((q) => proposalKey(q) === proposalKey(p)));
  if (fresh.length) setShown([...shown, ...fresh]);
  const redacted = m.redacted?.length ? (
    <p role="note" className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
      {t("ask.redacted")}
    </p>
  ) : null;

  if (m.mode === "medical") {
    const directory = listingById("annuaire-sante");
    return (
      <div className="space-y-3">
        {redacted}
        <p className="text-[16px] text-nuit">{t("ask.medical")}</p>
        <ActionCards cards={[{ kind: "emergency" }, ...(directory ? [{ kind: "service" as const, listingId: directory.id, external: true }] : [])]} />
        <ul className="grid gap-2">
          {snippetsById("emergency numbers", { locale: ctx.locale }, ["fact:emergency.samu", "fact:emergency.eu"]).map((s) => (
            <SnippetView key={s.id} s={s} />
          ))}
        </ul>
      </div>
    );
  }
  if (m.mode === "handoff") {
    return (
      <div className="space-y-3">
        <p className="text-[16px] text-nuit">{t("ask.handoff")}</p>
        <HandOffBlock stacked />
      </div>
    );
  }
  if (m.mode === "general") {
    const official = m.label === "official";
    return (
      <div className="space-y-3">
        {redacted}
        {m.text ? (
          <div className="rounded-xl border border-brume bg-white p-4">
            <p className={cn("inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-sm font-semibold", official ? "bg-ok-bg text-ok" : "bg-papier text-encre")}>
              {official ? <Landmark size={14} aria-hidden /> : <Globe size={14} aria-hidden />} {t(official ? "ask.general.official" : "ask.general.general")}
            </p>
            <p className="mt-2 whitespace-pre-line text-[16px] text-nuit">{m.text}</p>
            {!!m.removedFigures && <p className="mt-2 text-sm text-graphite">{t("ask.general.removed")}</p>}
            <p className="mt-2 text-sm text-graphite">{t("ask.general.note")}</p>
          </div>
        ) : (
          !m.aiNote &&
          aiState === "needs-consent" && (
            <div className="space-y-2">
              <p className="text-[16px] text-nuit">{t("ask.general.needsConsent")}</p>
              <button type="button" onClick={onAi} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                <Sparkles size={14} aria-hidden /> {t("ask.general.get")}
              </button>
            </div>
          )
        )}
        {!!m.sources?.length && (
          <div>
            <p className="text-sm font-bold uppercase tracking-wide text-none">{t("ask.general.sources")}</p>
            <ul className="mt-2 grid gap-1.5">
              {m.sources.map((s) => (
                <li key={s.url}>
                  <a href={s.url} target="_blank" rel="noopener noreferrer" className="inline-flex items-center gap-1.5 font-semibold text-encre hover:underline">
                    {s.title || t("ask.general.source")} <ExternalLink size={13} aria-hidden />
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
        {m.text && !m.sources?.length && <p className="text-sm text-graphite">{t("ask.general.noSources")}</p>}
        {m.aiNote && (
          <div className="space-y-2">
            <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
              {t(`ask.general.note.${m.aiNote}`)}
              {m.aiNote !== "off" && (
                <button type="button" onClick={onRetry} className="ml-2 inline-flex items-center gap-1 font-semibold underline">
                  <RotateCcw size={13} aria-hidden /> {t("ask.retry")}
                </button>
              )}
            </p>
            <a href="https://www.service-public.gouv.fr" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-semibold text-encre hover:underline">
              {t("ask.nothing.sp")} <ExternalLink size={14} aria-hidden />
            </a>
          </div>
        )}
        <FollowUps items={m.followUps} onAsk={onAsk} />
      </div>
    );
  }
  if (m.mode === "nothing") {
    return (
      <div className="space-y-3">
        {redacted}
        <p className="text-[16px] text-nuit">{t("ask.nothing")}</p>
        <ActionCards cards={cards} />
        <a href="https://www.service-public.gouv.fr" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-semibold text-encre hover:underline">
          {t("ask.nothing.sp")} <ExternalLink size={14} aria-hidden />
        </a>
        <a href="https://www.france-services.gouv.fr" target="_blank" rel="noopener noreferrer" className="flex items-center gap-1 font-semibold text-encre hover:underline">
          {t("ask.nothing.fs")} <ArrowRight size={14} aria-hidden />
        </a>
        <FollowUps items={m.followUps} onAsk={onAsk} />
      </div>
    );
  }

  // Concise by default: what matters most first, the rest one tap away.
  const first = snippets.filter((s) => s.kind === "topic" || s.kind === "mine").concat(snippets.filter((s) => s.kind !== "topic" && s.kind !== "mine")).slice(0, 3);
  const rest = snippets.filter((s) => !first.includes(s));

  return (
    <div className="space-y-4">
      {redacted}
      {m.mode === "ai" ? (
        <div className="rounded-xl border border-brume bg-white p-4">
          <p className="flex items-center gap-1.5 text-sm font-semibold text-warn">
            <Sparkles size={14} aria-hidden /> {t("ask.ai.label")}
          </p>
          <p className="mt-2 whitespace-pre-line text-[16px] text-nuit">{m.text}</p>
        </div>
      ) : (
        <p className="text-[16px] text-nuit">{snippets.length === 1 ? t("ask.rules.intro.one") : t("ask.rules.intro", { n: snippets.length })}</p>
      )}

      <ActionCards cards={cards} />
      <ProposalCards proposals={shown} />

      <div>
        <p className="text-sm font-bold uppercase tracking-wide text-none">{t(m.mode === "ai" ? "ask.ai.sources" : "ask.rules.sources")}</p>
        <ul className="mt-2 grid gap-2">
          {first.map((s) => (
            <SnippetView key={s.id} s={s} />
          ))}
        </ul>
        {rest.length > 0 && (
          <details className="mt-2">
            <summary className="min-h-10 cursor-pointer py-2 text-sm font-semibold text-encre">{t("ask.more", { n: rest.length })}</summary>
            <ul className="mt-1 grid gap-2">
              {rest.map((s) => (
                <SnippetView key={s.id} s={s} />
              ))}
            </ul>
          </details>
        )}
      </div>

      {m.aiNote && (
        <p role="status" className="rounded-lg bg-warn-bg px-3 py-2 text-sm text-warn">
          {t(`ask.ainote.${m.aiNote}`)}
          {m.aiNote !== "off" && m.aiNote !== "invalid" && (
            <button type="button" onClick={onRetry} className="ml-2 inline-flex items-center gap-1 font-semibold underline">
              <RotateCcw size={13} aria-hidden /> {t("ask.retry")}
            </button>
          )}
        </p>
      )}
      {m.mode === "rules" && !m.aiNote && (aiState === "needs-consent" || aiState === "on") && (
        <button type="button" onClick={onAi} className={buttonVariants({ variant: "secondary", size: "sm" })}>
          <Sparkles size={14} aria-hidden /> {t("ask.ai.get")}
        </button>
      )}

      <FollowUps items={m.followUps} onAsk={onAsk} />
    </div>
  );
}

/** What Ask Cachet AI knows and uses, with the switches. The profile is edited on the Me page only. */
function ContextPanel({ planSize, memoryTitles }: { planSize: number; memoryTitles: string[] }) {
  const t = useT();
  const p = useAppStore((s) => s.profile);
  const prefs = useAppStore((s) => s.assistantPrefs);
  const setPrefs = useAppStore((s) => s.setAssistantPrefs);
  if (!p) return null;
  const lang = p.language;
  const notGiven = t("ask.ctx.notgiven");
  const rows: [string, string][] = [
    [t("ask.ctx.country"), p.nationality === "ZZ" ? notGiven : countryName(p.nationality, lang)],
    [t("ask.ctx.town"), p.city ?? notGiven],
    [t("ask.ctx.situation"), journeys[p.journey]?.title.standard ?? notGiven],
    [t("ask.ctx.arrival"), p.arrival === "arrived" ? t("ask.ctx.arrived") : t("ask.ctx.before")],
    [t("ask.ctx.permit"), t(`ask.permit.${p.permitNow}`)],
    [t("ask.ctx.plan"), t("ask.ctx.plan.v", { n: planSize })],
  ];
  return (
    <section aria-labelledby="ask-ctx" className="rounded-2xl border border-brume bg-white p-4">
      <h2 id="ask-ctx" className="flex items-center gap-2 font-display text-lg font-bold">
        <UserRound size={18} className="text-encre" aria-hidden /> {t("ask.ctx.title")}
      </h2>
      <label className="mt-3 flex items-start gap-3">
        <input type="checkbox" checked={prefs.useProfile} onChange={(e) => setPrefs({ useProfile: e.target.checked })} className="mt-1 size-5 accent-[var(--color-encre)]" />
        <span className="text-[15px] text-nuit">{t("ask.ctx.use")}</span>
      </label>
      {prefs.useProfile ? (
        <dl className="mt-3 grid grid-cols-[auto_1fr] gap-x-3 gap-y-1 text-sm">
          {rows.map(([k, v]) => (
            <div key={k} className="contents">
              <dt className="text-none">{k}</dt>
              <dd className="font-semibold text-nuit">{v}</dd>
            </div>
          ))}
        </dl>
      ) : (
        <p className="mt-2 text-sm text-graphite">{t("ask.ctx.off")}</p>
      )}
      <p className="mt-2 text-sm text-graphite">{t("ask.ctx.never")}</p>
      <Link href="/app/me" className="mt-2 inline-flex items-center gap-1 text-sm font-semibold text-encre hover:underline">
        {t("ask.ctx.correct")} <ArrowRight size={13} aria-hidden />
      </Link>

      <div className="mt-4 border-t border-brume pt-3">
        <label className="flex items-start gap-3">
          <input type="checkbox" checked={prefs.memory} onChange={(e) => setPrefs({ memory: e.target.checked })} className="mt-1 size-5 accent-[var(--color-encre)]" />
          <span>
            <span className="flex items-center gap-1.5 text-[15px] font-semibold text-nuit">
              <Brain size={15} className="text-encre" aria-hidden /> {t("ask.mem.title")}
            </span>
            <span className="block text-sm text-graphite">{t("ask.mem.what")}</span>
          </span>
        </label>
        {prefs.memory && (
          <p className="mt-2 text-sm text-graphite">
            {memoryTitles.length ? t("ask.mem.now", { list: memoryTitles.map((x) => `“${x}”`).join(", ") }) : t("ask.mem.empty")}
          </p>
        )}
      </div>
    </section>
  );
}

export default function AskPage() {
  const t = useT();
  const mode = useMode();
  const plan = usePlan();
  const profile = useAppStore((s) => s.profile);
  const reports = useAppStore((s) => s.reports);
  const prefs = useAppStore((s) => s.assistantPrefs);
  const conversations = useAppStore((s) => s.conversations);
  const consentOn = useAppStore((s) => s.assistantConsentOn);
  const { startConversation, addMessage, updateMessage, deleteConversation, clearConversations, setAssistantConsent } = useAppStore.getState();
  const [activeId, setActiveId] = useState<string | null>(null);
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState(false);
  const [aiAvailable, setAiAvailable] = useState<boolean | null>(null);
  const [consentFor, setConsentFor] = useState<string | null>(null);
  const [confirmClear, setConfirmClear] = useState(false);
  const endRef = useRef<HTMLDivElement>(null);
  const asked = useRef(false);

  const summary = useMemo(() => summarisePlan(plan, reports), [plan, reports]);
  const ctx = useMemo(() => contextOf(profile, prefs.useProfile, summary), [profile, prefs.useProfile, summary]);
  const locale = profile?.language ?? "en";
  const active = conversations.find((c) => c.id === activeId) ?? null;
  const earlier = useMemo(() => (prefs.memory ? conversations.filter((c) => c.id !== activeId).slice(0, 3).map((c) => c.title) : []), [prefs.memory, conversations, activeId]);

  // Conversations not used for CONVERSATION_DAYS are deleted from the device.
  useEffect(() => {
    useAppStore.getState().pruneConversations();
  }, []);
  useEffect(() => {
    fetchRuntimeConfig()
      .then((cfg) => setAiAvailable(explainAvailable(cfg)))
      .catch(() => setAiAvailable(false));
  }, []);
  useEffect(() => {
    endRef.current?.scrollIntoView({ block: "end", behavior: "smooth" });
  }, [active?.messages.length]);

  const aiState: "unknown" | "off" | "needs-consent" | "on" = aiAvailable === null ? "unknown" : !aiAvailable ? "off" : consentOn ? "on" : "needs-consent";

  const titleOf = (id: string) => {
    const s = allSteps().find((x) => x.id === id);
    return s ? pickCopy(s.title, mode) : undefined;
  };
  const frOf = (id: string) => glossary.find((g) => g.id === id)?.fr;

  const catQuestions = CATS.map((c) => t(`ask.cat.${c}.q`));

  /** Ask the AI to reword the answer already shown. Keeps the list answer on any failure. */
  const runAi = async (cid: string, mid: string) => {
    const st = useAppStore.getState();
    const conv = st.conversations.find((c) => c.id === cid);
    const m = conv?.messages.find((x) => x.id === mid);
    if (!conv || !m?.question) return;
    const p = st.profile;
    const use = st.assistantPrefs.useProfile && !!p;
    const lang = p && (ASSISTANT_LANGS as readonly string[]).includes(p.explainLanguage) ? p.explainLanguage : (p?.language ?? "en");
    const idx = conv.messages.findIndex((x) => x.id === mid);
    const history = conv.messages
      .slice(Math.max(0, idx - 5), idx - 1)
      .filter((x) => x.text)
      .slice(-4)
      .map((x) => ({ role: x.role, text: x.text.slice(0, 600) }));
    setBusy(true);
    updateMessage(cid, mid, { aiNote: undefined });
    if (m.mode === "general") {
      const k = classify(m.question, m.snippetIds.length > 0);
      const g = await requestGeneralAnswer({ question: m.question, language: lang, kind: k === "current" || k === "admin" ? k : "general", history });
      setBusy(false);
      if (g.kind === "ok") updateMessage(cid, mid, { text: g.answer, label: g.label, sources: g.sources, removedFigures: g.removedFigures });
      else updateMessage(cid, mid, { aiNote: g.kind });
      return;
    }
    const out = await requestAiAnswer({
      question: m.question,
      situation: use
        ? { journey: p.journey, nationality: p.nationality === "ZZ" ? undefined : p.nationality, arrival: p.arrival, permitNow: p.permitNow, region: p.region }
        : {},
      plan: use ? summary : undefined,
      earlier: st.assistantPrefs.memory ? st.conversations.filter((c) => c.id !== cid).slice(0, 3).map((c) => c.title) : [],
      language: lang,
      history,
    });
    setBusy(false);
    if (out.kind === "ok") updateMessage(cid, mid, { mode: "ai", text: out.answer, snippetIds: out.cites, followUps: out.followUps.length ? out.followUps : m.followUps });
    else updateMessage(cid, mid, { aiNote: out.kind });
  };

  const ask = async (raw: string) => {
    // A card number, an IBAN or a password never reaches storage, the AI or the server.
    const { text: clean, found } = redactSensitive(raw.trim().slice(0, 600));
    const question = clean;
    const redacted = found.length ? found : undefined;
    if (question.length < 2 || busy) return;
    setQ("");
    const cid = activeId && conversations.some((c) => c.id === activeId) ? activeId : startConversation(question);
    setActiveId(cid);
    const now = new Date().toISOString();
    addMessage(cid, { id: newId(), role: "user", text: question, at: now, snippetIds: [], followUps: [] });
    const mid = newId();

    if (redFlagQuestion(question).length) {
      addMessage(cid, { id: mid, role: "assistant", text: "", at: now, question, mode: "handoff", redacted, snippetIds: [], followUps: [] });
      return;
    }
    if (medicalAdviceQuestion(question)) {
      addMessage(cid, { id: mid, role: "assistant", text: "", at: now, question, mode: "medical", redacted, snippetIds: [], followUps: [] });
      return;
    }
    const snippets = retrieve(question, ctx);
    // The code sorts the question; general and current ones go to the AI with live search.
    const kind = classify(question, snippets.length > 0);
    if (usesSearch(kind, snippets.length > 0) && (aiState === "on" || aiState === "needs-consent")) {
      addMessage(cid, { id: mid, role: "assistant", text: "", at: now, question, mode: "general", redacted, snippetIds: snippets.map((s) => s.id), followUps: [] });
      if (aiState === "on") await runAi(cid, mid);
      return;
    }
    if (!snippets.length) {
      addMessage(cid, { id: mid, role: "assistant", text: "", at: now, question, mode: "nothing", redacted, snippetIds: [], followUps: catQuestions.slice(0, 3) });
      return;
    }
    addMessage(cid, {
      id: mid,
      role: "assistant",
      text: "",
      at: now,
      question,
      mode: "rules",
      redacted,
      snippetIds: snippets.map((s) => s.id),
      followUps: followUpsFor(snippets, locale, titleOf, frOf),
    });
    if (aiState === "on") await runAi(cid, mid);
  };

  // A question handed over from the Today page (?q=...), asked once.
  useEffect(() => {
    const v = new URLSearchParams(window.location.search).get("q");
    if (!v || v.trim().length < 2) return;
    const id = window.setTimeout(() => {
      if (asked.current) return;
      asked.current = true;
      window.history.replaceState(null, "", "/app/ask");
      void ask(v);
    }, 0);
    return () => window.clearTimeout(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const next = plan.find((s) => s.status !== "done" && !s.infoOnly);
  const starters = useMemo(() => {
    const open = plan.filter((s) => s.status !== "done" && !s.infoOnly && s.origin !== "letter").slice(0, 2);
    return open.map((s) => t("ask.starter.step", { title: pickCopy(s.title, mode) }));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [plan, mode, locale]);
  const last = prefs.memory ? conversations.find((c) => c.id !== activeId) : undefined;
  const suggested = useMemo(
    () => (prefs.useProfile ? startersFor(profile, { done: plan.filter((s) => s.status === "done").length, total: plan.length }).map((k) => t(k)) : []),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [profile, plan, prefs.useProfile, locale],
  );

  return (
    <div className="space-y-6">
      <header className="relative overflow-hidden rounded-2xl bg-nuit p-5 text-white sm:p-7">
        <p className="flex items-center gap-2 text-sm font-semibold text-white/70">
          <Sparkles size={15} aria-hidden /> {t("ask.kicker")}
        </p>
        <h1 className="mt-1 font-display text-3xl font-extrabold text-white sm:text-4xl">{t("ask.title")}</h1>
        <p className="mt-1 max-w-2xl text-lg text-white/85">{t("ask.sub")}</p>
        <p className="mt-3 max-w-2xl text-sm text-white/70">{t("ask.how")}</p>
      </header>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-[minmax(0,1fr)_300px]">
        <section aria-label={t("ask.thread")} className="space-y-4">
          <div className="space-y-5 rounded-2xl border border-brume bg-white p-4 sm:p-6" aria-live="polite">
            {!active || active.messages.length === 0 ? (
              <div className="space-y-5">
                <div>
                  <p className="font-display text-xl font-bold text-nuit">{t("ask.welcome.title")}</p>
                  {profile && prefs.useProfile ? (
                    <p className="mt-1 text-[16px] text-graphite">
                      {t("ask.welcome.known", {
                        situation: journeys[profile.journey]?.title.standard ?? "",
                        where: profile.city ?? (profile.region === "lille" ? "Lille" : t("ask.welcome.france")),
                      })}
                    </p>
                  ) : (
                    <p className="mt-1 text-[16px] text-graphite">{t("ask.welcome.generic")}</p>
                  )}
                  {profile && prefs.useProfile && next && (
                    <p className="mt-2 rounded-xl bg-papier px-4 py-3 text-[15px] text-nuit">
                      <span className="font-semibold">{t("ask.welcome.next")}</span> {pickCopy(next.title, mode)}
                      {next.dueDate ? ` · ${t("ask.welcome.due", { date: next.dueDate })}` : ""}
                    </p>
                  )}
                  {last && (
                    <button type="button" onClick={() => setActiveId(last.id)} className="mt-2 text-left text-[15px] font-semibold text-encre hover:underline">
                      {t("ask.welcome.last", { title: last.title })}
                    </button>
                  )}
                </div>
                {suggested.length > 0 && (
                  <div>
                    <p className="text-sm font-bold uppercase tracking-wide text-none">{t("ask.starters.you")}</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {suggested.map((s) => (
                        <li key={s}>
                          <button type="button" onClick={() => void ask(s)} className="min-h-11 rounded-full border-2 border-encre/30 bg-white px-4 text-left font-semibold text-nuit hover:border-encre">
                            {s}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                {starters.length > 0 && (
                  <div>
                    <p className="text-sm font-bold uppercase tracking-wide text-none">{t("ask.starters.plan")}</p>
                    <ul className="mt-2 flex flex-wrap gap-2">
                      {starters.map((s) => (
                        <li key={s}>
                          <button type="button" onClick={() => void ask(s)} className="min-h-11 rounded-full bg-papier px-4 text-left font-semibold text-nuit hover:bg-brume">
                            {s}
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}
                <div>
                  <p className="text-sm font-bold uppercase tracking-wide text-none">{t("ask.starters.life")}</p>
                  <ul className="mt-2 grid gap-2 sm:grid-cols-3">
                    {CATS.map((c, i) => (
                      <li key={c}>
                        <button
                          type="button"
                          onClick={() => void ask(catQuestions[i])}
                          className={cn(
                            "flex h-full min-h-14 w-full flex-col items-start rounded-xl border-2 px-3 py-2 text-left hover:border-encre",
                            c === "emergency" ? "border-bad/40 bg-bad-bg" : "border-brume bg-white",
                          )}
                        >
                          <span className={cn("text-xs font-bold uppercase tracking-wide", c === "emergency" ? "text-bad" : "text-encre")}>{t(`ask.cat.${c}`)}</span>
                          <span className="text-[15px] font-semibold text-nuit">{catQuestions[i]}</span>
                        </button>
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            ) : (
              active.messages.map((m) =>
                m.role === "user" ? (
                  <div key={m.id} className="flex justify-end">
                    <p className="max-w-[85%] rounded-2xl rounded-br-md bg-nuit px-4 py-2.5 text-[16px] text-white">{m.text}</p>
                  </div>
                ) : (
                  <div key={m.id} className="flex gap-3">
                    <span className="mt-1 grid size-8 shrink-0 place-items-center rounded-full bg-nuit font-display text-sm font-extrabold text-white" aria-hidden>
                      C
                    </span>
                    <div className="min-w-0 flex-1">
                      <AnswerView
                        m={m}
                        ctx={ctx}
                        onAsk={ask}
                        aiState={aiState}
                        onAi={() => (consentOn ? void runAi(active.id, m.id) : setConsentFor(m.id))}
                        onRetry={() => void runAi(active.id, m.id)}
                      />
                    </div>
                  </div>
                ),
              )
            )}
            {busy && (
              <p role="status" className="flex items-center gap-2 text-graphite">
                <Loader2 size={16} className="animate-spin" aria-hidden /> {t("ask.loading")}
              </p>
            )}
            <div ref={endRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void ask(q);
            }}
            className="sticky bottom-20 rounded-2xl border-2 border-brume bg-white p-2 shadow-sm focus-within:border-encre lg:bottom-4"
          >
            <label htmlFor="ask-q" className="sr-only">
              {t("ask.label")}
            </label>
            <textarea
              id="ask-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === "Enter" && !e.shiftKey) {
                  e.preventDefault();
                  void ask(q);
                }
              }}
              rows={2}
              maxLength={600}
              placeholder={t("ask.label")}
              className="w-full resize-none bg-transparent px-3 py-2 text-[17px] text-nuit outline-none placeholder:text-none"
            />
            <div className="flex items-center justify-between gap-2 px-2 pb-1">
              <p className="text-xs text-none">
                {t("ask.retention", { days: CONVERSATION_DAYS })}
              </p>
              <button type="submit" disabled={busy || q.trim().length < 2} className={cn(buttonVariants(), "shrink-0")}>
                {t("ask.send")} <ArrowRight size={16} aria-hidden />
              </button>
            </div>
          </form>
          {aiState === "off" && <p className="text-sm text-none">{t("ask.ai.off")}</p>}
        </section>

        <aside className="space-y-3">
          <button type="button" onClick={() => setActiveId(null)} className={cn(buttonVariants({ variant: "secondary" }), "w-full")}>
            <MessageSquarePlus size={16} aria-hidden /> {t("ask.new")}
          </button>
          {conversations.length > 0 && (
            <section className="rounded-2xl border border-brume bg-white p-3">
              <h2 className="px-2 text-sm font-bold uppercase tracking-wide text-none">{t("ask.history")}</h2>
              <ul className="mt-2 space-y-1">
                {conversations.map((c) => (
                  <li key={c.id} className={cn("flex items-center gap-1 rounded-lg", c.id === activeId && "bg-papier")}>
                    <button type="button" onClick={() => setActiveId(c.id)} aria-current={c.id === activeId ? "true" : undefined} className="min-h-10 min-w-0 flex-1 truncate px-2 text-left text-[15px] font-semibold text-nuit">
                      {c.title}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        deleteConversation(c.id);
                        if (c.id === activeId) setActiveId(null);
                      }}
                      aria-label={t("ask.delete", { title: c.title })}
                      className="grid size-10 shrink-0 place-items-center rounded-lg text-none hover:bg-bad-bg hover:text-bad"
                    >
                      <Trash2 size={16} aria-hidden />
                    </button>
                  </li>
                ))}
              </ul>
              {confirmClear ? (
                <div className="mt-2 rounded-lg bg-bad-bg p-2 text-sm">
                  <p className="text-bad">{t("ask.clear.confirm")}</p>
                  <div className="mt-2 flex gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        clearConversations();
                        setActiveId(null);
                        setConfirmClear(false);
                      }}
                      className="min-h-9 rounded-lg bg-bad px-3 font-semibold text-white"
                    >
                      {t("ask.clear.yes")}
                    </button>
                    <button type="button" onClick={() => setConfirmClear(false)} className="min-h-9 rounded-lg px-3 font-semibold text-nuit">
                      {t("ask.clear.no")}
                    </button>
                  </div>
                </div>
              ) : (
                <button type="button" onClick={() => setConfirmClear(true)} className="mt-2 min-h-9 w-full rounded-lg px-2 text-left text-sm font-semibold text-bad hover:bg-bad-bg">
                  {t("ask.clear")}
                </button>
              )}
            </section>
          )}
          <ContextPanel planSize={summary.steps.length} memoryTitles={earlier} />
          <p className="px-1 text-sm text-none">{t("ask.notlegal")}</p>
          {consentOn && (
            <button type="button" onClick={() => setAssistantConsent(false)} className="px-1 text-left text-sm font-semibold text-encre hover:underline">
              {t("ask.ai.stop")}
            </button>
          )}
        </aside>
      </div>

      {consentFor && active && (
        <ConsentSheet
          title="ask.consent.title"
          items={["ask.consent.what", "ask.consent.plan", "ask.consent.who", "ask.consent.search", "ask.consent.keep", "ask.consent.wrong"]}
          yes="ask.consent.yes"
          no="ask.consent.no"
          onAccept={() => {
            setAssistantConsent(true);
            const mid = consentFor;
            setConsentFor(null);
            void runAi(active.id, mid);
          }}
          onSamples={() => setConsentFor(null)}
          onClose={() => setConsentFor(null)}
        />
      )}
    </div>
  );
}
