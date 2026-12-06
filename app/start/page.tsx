"use client";
import { useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowLeft, ArrowRight, Check, Search, Lock } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { translate, type I18nKey } from "@/i18n";
import type { JourneyId, Language, PermitNow, Profile, UiMode } from "@/lib/contracts";
import { COUNTRY_CODES, countryName, isEuEeaCh } from "@/lib/countries";
import { CountryBadge } from "@/components/CountryBadge";
import { countryPacks, facts, journeys, glossary } from "@/lib/content";
import { plan, upcomingDeadlines } from "@/lib/journey/plan";
import { addMonths, formatDate } from "@/lib/journey/dates";
import { sourcedPairs } from "@/lib/words/lookup";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { Logo, LogoMark } from "@/components/Logo";
import { ModePreview } from "@/components/ModePreview";
import { StampReveal } from "@/components/StampReveal";
import { Pictogram } from "@/components/Pictogram";
import { useToday } from "@/store/hooks";
import { Mascot } from "@/components/game/Mascot";

type Choice = "study" | "work_after" | "short" | "protection" | "work" | "family" | "business";
type Where = "before" | "recent" | "longer";
type Draft = {
  language: Language;
  choice?: Choice;
  nationality?: string;
  where?: Where;
  arrivalDate?: string;
  permitNow?: PermitNow;
  permitExpiry?: string;
  region?: "lille" | "other";
  city?: string;
  uiMode?: UiMode;
  largeText: boolean;
  readAloud: boolean;
};

const KEY = "cachet-onboarding";
const JOURNEY: Record<Choice, JourneyId> = {
  study: "student-arrival",
  work_after: "student-to-work",
  short: "short-to-long",
  protection: "refugee-first-steps",
  work: "worker",
  family: "family",
  business: "founder",
};
const STUDY_CHOICES: Choice[] = ["study", "work_after"];
const CHOICE_ICON = { study: "school", work_after: "laptop", short: "plane", protection: "shield", work: "building", family: "people", business: "euro" } as const;

function OptionCard({
  selected,
  onSelect,
  title,
  desc,
  icon,
  children,
  disabled,
  index,
}: {
  selected: boolean;
  onSelect: () => void;
  title: string;
  desc?: string;
  icon?: React.ReactNode;
  children?: React.ReactNode;
  disabled?: boolean;
  index?: number;
}) {
  return (
    <button
      type="button"
      role="radio"
      aria-checked={selected}
      disabled={disabled}
      onClick={onSelect}
      style={index !== undefined ? { animationDelay: `${index * 55}ms` } : undefined}
      className={cn(
        "anim-pop-in-b group relative flex w-full items-center gap-4 rounded-[var(--radius-card)] border-2 bg-white p-4 text-left transition-[border-color,box-shadow,transform,background-color] duration-150 active:translate-y-[3px] disabled:cursor-not-allowed disabled:opacity-50",
        selected
          ? "border-encre bg-[#f2f4ff] shadow-[0_4px_0_var(--encre)] active:shadow-[0_1px_0_var(--encre)]"
          : "border-brume shadow-[0_4px_0_var(--brume)] hover:-translate-y-0.5 hover:border-encre-clair active:shadow-[0_1px_0_var(--brume)]",
      )}
    >
      {icon && (
        <span className={cn("grid size-14 shrink-0 place-items-center rounded-xl transition-colors", selected ? "bg-white" : "bg-papier group-hover:bg-[#eef0fb]")}>{icon}</span>
      )}
      <span className="min-w-0 flex-1">
        <span className="block font-display text-lg font-bold leading-tight text-nuit">{title}</span>
        {desc && <span className="mt-0.5 block text-[15px] text-graphite">{desc}</span>}
        {children}
      </span>
      <span
        aria-hidden
        className={cn("grid size-7 shrink-0 place-items-center rounded-full border-2 transition-all", selected ? "scale-110 border-encre bg-encre text-white" : "border-brume")}
      >
        {selected && <Check size={15} strokeWidth={3.5} className="anim-pop-in" />}
      </span>
    </button>
  );
}

function Switch({ checked, onChange, label }: { checked: boolean; onChange: (v: boolean) => void; label: string }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
      className="flex min-h-12 w-full items-center justify-between gap-3 rounded-[var(--radius-card)] border border-brume bg-white px-4 py-2 text-left font-semibold text-nuit"
    >
      {label}
      <span className={cn("relative h-7 w-12 rounded-full transition-colors", checked ? "bg-encre" : "bg-brume")}>
        <span className={cn("absolute top-1 size-5 rounded-full bg-white shadow transition-transform", checked ? "translate-x-6" : "translate-x-1")} />
      </span>
    </button>
  );
}

export default function StartPage() {
  const router = useRouter();
  const setProfile = useAppStore((s) => s.setProfile);
  const today = useToday();
  const [draft, setDraft] = useState<Draft>({ language: "en", largeText: false, readAloud: false });
  const [step, setStep] = useState(0);
  const [loaded, setLoaded] = useState(false);
  const [query, setQuery] = useState("");
  const [revealed, setRevealed] = useState<Profile | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const columnRef = useRef<HTMLDivElement>(null);
  const t = (k: I18nKey, v?: Record<string, string | number>) => translate(draft.language, k, v);

  // Autosave on this device.
  useEffect(() => {
    try {
      const raw = localStorage.getItem(KEY);
      if (raw) {
        const saved = JSON.parse(raw) as { draft: Draft; step: number };
        // Restoring a device-only draft after mount keeps server and client HTML identical.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setDraft(saved.draft);
        setStep(Math.min(saved.step, 5));
      }
    } catch {
      /* ignore */
    }
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (loaded) localStorage.setItem(KEY, JSON.stringify({ draft, step }));
  }, [draft, step, loaded]);
  useEffect(() => {
    if (loaded) headingRef.current?.focus();
  }, [step, loaded]);
  useEffect(() => {
    document.documentElement.lang = draft.language;
    document.documentElement.classList.toggle("large-text", draft.largeText);
  }, [draft.language, draft.largeText]);

  const set = (p: Partial<Draft>) => setDraft((d) => ({ ...d, ...p }));
  const isRefugee = draft.choice === "protection";
  const eu = draft.nationality ? isEuEeaCh(draft.nationality) : false;

  const countries = useMemo(() => {
    const list = COUNTRY_CODES.map((c) => ({ code: c, name: countryName(c, draft.language) })).sort((a, b) => a.name.localeCompare(b.name));
    const q = query.trim().toLowerCase();
    return q ? list.filter((c) => c.name.toLowerCase().includes(q) || c.code.toLowerCase() === q) : list;
  }, [query, draft.language]);

  const needsPermit = draft.where !== undefined && draft.where !== "before" && !isRefugee;
  const isStudy = !!draft.choice && STUDY_CHOICES.includes(draft.choice);
  const permitOptions: PermitNow[] = eu
    ? ["not_applicable", "not_sure"]
    : [isStudy ? "vlsts_student" : "vlsts_other", "residence_permit", "short_stay_visa", "none_or_expired", "not_sure"];

  const canNext = [
    true,
    !!draft.choice,
    !!draft.nationality,
    !!draft.where && !!draft.arrivalDate && (!needsPermit || !!draft.permitNow),
    !!draft.region,
    !!draft.uiMode,
  ][step];

  /** Questions after the journey can be skipped: the plan then shows no dates that depend on them. */
  const canSkip = step >= 2;
  function skip() {
    if (step === 2) set({ nationality: undefined });
    if (step === 3) set({ where: undefined, arrivalDate: undefined, permitNow: undefined, permitExpiry: undefined });
    if (step === 4) set({ region: undefined, city: undefined });
    if (step === 5) set({ uiMode: undefined });
    if (step < 5) setStep(step + 1);
    else finish();
  }

  function next() {
    if (step === 3 && draft.permitNow === "none_or_expired") {
      // Safe exit: store nothing.
      localStorage.removeItem(KEY);
      router.push("/help");
      return;
    }
    if (step < 5) setStep(step + 1);
    else finish();
  }

  function finish() {
    const p: Profile = {
      journey: JOURNEY[draft.choice ?? "study"],
      // "ZZ" is the standard code for "unknown region": no country comparison is shown.
      nationality: draft.nationality ?? "ZZ",
      euEeaCh: eu,
      arrival: draft.where === "before" ? "before" : "arrived",
      arrivalDate: draft.arrivalDate,
      permitNow: isRefugee ? "not_applicable" : draft.where === "before" ? (eu ? "not_applicable" : isStudy ? "vlsts_student" : "vlsts_other") : draft.permitNow ?? "not_sure",
      permitExpiry: draft.permitExpiry || undefined,
      region: draft.region ?? "other",
      city: draft.city?.trim() || undefined,
      uiMode: draft.uiMode ?? "standard",
      largeText: draft.largeText,
      readAloud: draft.readAloud,
      language: draft.language,
      explainLanguage: draft.language,
    };
    setProfile(p);
    localStorage.removeItem(KEY);
    setRevealed(p);
  }

  const nextRef = useRef(next);
  useEffect(() => {
    nextRef.current = next;
  });
  useEffect(() => {
    const node = columnRef.current;
    if (!node || revealed) return;
    function onKey(e: KeyboardEvent) {
      const el = e.target as HTMLElement;
      const isOption = el.getAttribute("role") === "radio" || el.getAttribute("role") === "option";
      if (e.key === "Enter" && canNext && (isOption || (el.tagName !== "BUTTON" && el.tagName !== "A"))) {
        e.preventDefault();
        nextRef.current();
      }
    }
    node.addEventListener("keydown", onKey);
    return () => node.removeEventListener("keydown", onKey);
  }, [revealed, canNext]);

  if (revealed) return <Reveal profile={revealed} today={today} t={t} onGo={() => router.push(revealed.uiMode === "guided" ? "/app/path" : "/app")} />;

  const total = 6;
  const questions: I18nKey[] = ["onb.q1", "onb.q2", "onb.q3", "onb.q4", "onb.q5", "onb.q6"];

  return (
    <div className="min-h-dvh bg-papier lg:grid lg:grid-cols-[minmax(0,1fr)_460px] xl:grid-cols-[minmax(0,1fr)_540px]">
      <a href="#q" className="skip-link">
        {t("skip")}
      </a>
      <div ref={columnRef} className="relative flex min-h-dvh flex-col">
        <div className="tricolore h-1" aria-hidden />
        <header className="mx-auto flex w-full max-w-2xl items-center gap-4 px-5 pt-5">
          <Link href="/" aria-label="Home" className="shrink-0">
            <Logo compact />
          </Link>
          <div
            className="h-4 flex-1 overflow-hidden rounded-full bg-brume"
            role="progressbar"
            aria-label={t("onb.step", { n: step + 1, total })}
            aria-valuemin={1}
            aria-valuemax={total}
            aria-valuenow={step + 1}
          >
            <div
              className="shine relative h-full rounded-full bg-encre transition-[width] duration-500 ease-out"
              style={{ width: `${((step + (canNext ? 1 : 0.5)) / total) * 100}%` }}
            >
              <span className="absolute inset-x-2 top-1 h-1 rounded-full bg-white/30" />
            </div>
          </div>
          <span className="shrink-0 font-display text-sm font-extrabold text-none">
            {step + 1}/{total}
          </span>
        </header>

        <main id="q" className="mx-auto w-full max-w-2xl flex-1 px-5 pb-40 pt-8">
          {step === 0 && (
            <p className="anim-rise mb-6 flex items-start gap-2 rounded-[var(--radius-card)] border border-brume bg-white p-3 text-[15px] text-graphite">
              <Lock size={18} className="mt-0.5 shrink-0 text-encre" aria-hidden />
              {t("onb.device")}
            </p>
          )}
          <div key={`h${step}`} className="anim-slide-right flex items-end gap-3">
            <Mascot size={64} className="anim-float shrink-0" mood={canNext ? "cheer" : "happy"} />
            <div className="relative mb-4 rounded-2xl border-2 border-brume bg-white px-4 py-3 shadow-[0_4px_0_var(--brume)]">
              <span className="absolute -left-2 bottom-4 size-4 rotate-45 border-b-2 border-l-2 border-brume bg-white" aria-hidden />
              <p className="text-xs font-bold uppercase tracking-wider text-encre">{t("onb.step", { n: step + 1, total })}</p>
              <h1 ref={headingRef} tabIndex={-1} className="mt-0.5 font-display text-2xl font-extrabold outline-none sm:text-3xl">
                {t(questions[step])}
              </h1>
            </div>
          </div>

        <div key={step} className="anim-slide-right mt-7 space-y-3" role="radiogroup" aria-label={t(questions[step])}>
          {step === 0 && (
            <>
              <OptionCard index={0} selected={draft.language === "en"} onSelect={() => set({ language: "en" })} title="English" icon={<CountryBadge code="EN" />} />
              <OptionCard index={1} selected={draft.language === "fr"} onSelect={() => set({ language: "fr" })} title="Français" icon={<CountryBadge code="FR" />} />
              <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
                {[
                  ["Español", "es"],
                  ["العربية", "ar"],
                  ["中文", "zh"],
                  ["Português", "pt"],
                ].map(([n, c]) => (
                  <div key={c} lang={c} className="rounded-[var(--radius-card)] border border-dashed border-brume bg-white/60 px-3 py-3 text-center text-graphite">
                    <div className="font-semibold">{n}</div>
                    <div className="text-xs text-none">{t("onb.soon")}</div>
                  </div>
                ))}
              </div>
            </>
          )}

          {step === 1 &&
            (["study", "work_after", "work", "family", "business", "short", "protection"] as Choice[]).map((c, i) => (
              <OptionCard
                key={c}
                index={i}
                selected={draft.choice === c}
                onSelect={() => set({ choice: c })}
                title={t(`onb.q2.${c}` as I18nKey)}
                desc={t(`onb.q2.${c}.d` as I18nKey)}
                icon={<Pictogram name={CHOICE_ICON[c]} size={40} />}
              />
            ))}

          {step === 2 && (
            <>
              <label className="relative block">
                <span className="sr-only">{t("onb.q3.search")}</span>
                <Search size={20} className="absolute left-4 top-1/2 -translate-y-1/2 text-none" aria-hidden />
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder={t("onb.q3.search")}
                  className="h-14 w-full rounded-[var(--radius-card)] border-2 border-brume bg-white pl-12 pr-4 text-lg text-nuit shadow-[0_4px_0_var(--brume)] outline-none transition-colors placeholder:text-none focus:border-encre"
                />
              </label>
              {draft.nationality && (
                <div className="anim-rise flex items-center gap-3 rounded-[var(--radius-card)] bg-nuit p-4 text-white">
                  <CountryBadge code={draft.nationality} dark className="h-10 min-w-12 text-base" />
                  <div>
                    <div className="font-display text-lg font-bold text-white">{countryName(draft.nationality, draft.language)}</div>
                    <div className="text-sm text-encre-clair">
                      {countryPacks[draft.nationality] ? t("onb.q3.pack", { country: countryName(draft.nationality, draft.language) }) : t("onb.q3.nopack")}
                    </div>
                  </div>
                </div>
              )}
              <ul className="max-h-[46vh] overflow-y-auto rounded-[var(--radius-card)] border border-brume bg-white" role="listbox" aria-label={t("onb.q3")}>
                {countries.map((c) => (
                  <li key={c.code}>
                    <button
                      type="button"
                      role="option"
                      aria-selected={draft.nationality === c.code}
                      onClick={() => set({ nationality: c.code })}
                      className={cn(
                        "flex min-h-12 w-full items-center gap-3 border-b border-brume/70 px-4 text-left last:border-b-0 hover:bg-papier",
                        draft.nationality === c.code && "bg-brume/60 font-bold text-nuit",
                      )}
                    >
                      <CountryBadge code={c.code} />
                      <span className="flex-1">{c.name}</span>
                      {countryPacks[c.code] && <span className="rounded-full bg-ok-bg px-2 py-0.5 text-xs font-bold text-ok">Words</span>}
                      {draft.nationality === c.code && <Check size={18} className="text-encre" aria-hidden />}
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}

          {step === 3 && (
            <>
              {(["before", "recent", "longer"] as Where[]).map((w, i) => (
                <OptionCard
                  key={w}
                  index={i}
                  selected={draft.where === w}
                  onSelect={() =>
                    set({
                      where: w,
                      arrivalDate: w === "before" ? addMonths(today, 1) : w === "recent" ? addMonths(today, -1) : addMonths(today, -6),
                      permitNow: undefined,
                    })
                  }
                  title={t(`onb.q4.${w}` as I18nKey)}
                  icon={<Pictogram name={w === "before" ? "plane" : w === "recent" ? "calendar" : "house"} size={36} />}
                />
              ))}
              {draft.where && (
                <div className="anim-rise space-y-5 rounded-[var(--radius-card)] border border-brume bg-white p-4">
                  <label className="block">
                    <span className="font-semibold text-nuit">{t(draft.where === "before" ? "onb.q4.date.before" : "onb.q4.date.after")}</span>
                    <input
                      type="date"
                      value={draft.arrivalDate ?? ""}
                      onChange={(e) => set({ arrivalDate: e.target.value })}
                      className="mt-2 h-12 w-full rounded-[var(--radius-btn)] border-2 border-brume px-3 text-nuit outline-none focus:border-encre"
                    />
                  </label>
                  {needsPermit && (
                    <fieldset>
                      <legend className="font-semibold text-nuit">{t("onb.q4.permit")}</legend>
                      <div className="mt-2 grid gap-2">
                        {permitOptions.map((p) => (
                          <label
                            key={p}
                            className={cn(
                              "flex min-h-12 cursor-pointer items-center gap-3 rounded-[var(--radius-btn)] border-2 px-3",
                              draft.permitNow === p ? "border-encre bg-papier" : "border-brume",
                            )}
                          >
                            <input type="radio" name="permit" className="size-4 accent-[var(--encre)]" checked={draft.permitNow === p} onChange={() => set({ permitNow: p })} />
                            <span className="text-nuit">{t(`onb.permit.${p}` as I18nKey)}</span>
                          </label>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  {needsPermit && (draft.permitNow === "vlsts_student" || draft.permitNow === "vlsts_other" || draft.permitNow === "residence_permit") && (
                    <label className="block">
                      <span className="font-semibold text-nuit">{t("onb.q4.expiry")}</span>
                      <input
                        type="date"
                        value={draft.permitExpiry ?? ""}
                        onChange={(e) => set({ permitExpiry: e.target.value })}
                        className="mt-2 h-12 w-full rounded-[var(--radius-btn)] border-2 border-brume px-3 text-nuit outline-none focus:border-encre"
                      />
                    </label>
                  )}
                </div>
              )}
            </>
          )}

          {step === 4 && (
            <>
              <OptionCard index={0} selected={draft.region === "lille"} onSelect={() => set({ region: "lille" })} title={t("onb.q5.lille")} desc={t("onb.q5.lille.d")} icon={<Pictogram name="bus" size={40} />} />
              <OptionCard index={1} selected={draft.region === "other"} onSelect={() => set({ region: "other" })} title={t("onb.q5.other")} desc={t("onb.q5.other.d")} icon={<Pictogram name="building" size={40} />} />
              <div className="rounded-[var(--radius-card)] border border-brume bg-white p-4">
                <label htmlFor="onb-city" className="font-semibold text-nuit">
                  {t("onb.q5.city")}
                </label>
                <p id="onb-city-hint" className="mt-0.5 text-sm text-graphite">
                  {t("onb.q5.city.hint")}
                </p>
                <input
                  id="onb-city"
                  aria-describedby="onb-city-hint"
                  value={draft.city ?? ""}
                  onChange={(e) => set({ city: e.target.value.slice(0, 80) })}
                  autoComplete="address-level2"
                  className="mt-2 h-12 w-full rounded-[var(--radius-btn)] border-2 border-brume px-3 text-nuit outline-none focus:border-encre"
                />
              </div>
            </>
          )}

          {step === 5 && (
            <>
              <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                {(["guided", "standard", "expert"] as UiMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    role="radio"
                    aria-checked={draft.uiMode === m}
                    onClick={() => set({ uiMode: m, largeText: m === "guided" ? true : draft.largeText })}
                    className={cn(
                      "anim-pop-in-b flex flex-col gap-3 rounded-[var(--radius-card)] border-2 bg-white p-3 text-left transition active:translate-y-[3px]",
                      draft.uiMode === m ? "border-encre bg-[#f2f4ff] shadow-[0_4px_0_var(--encre)]" : "border-brume shadow-[0_4px_0_var(--brume)] hover:-translate-y-0.5 hover:border-encre-clair",
                    )}
                  >
                    <ModePreview mode={m} />
                    <span className="flex items-center justify-between gap-2">
                      <span className="font-display text-base font-bold leading-tight text-nuit">{t(`onb.q6.${m}` as I18nKey)}</span>
                      <span className={cn("grid size-5 shrink-0 place-items-center rounded-full border-2", draft.uiMode === m ? "border-encre bg-encre text-white" : "border-brume")}>
                        {draft.uiMode === m && <Check size={12} strokeWidth={4} />}
                      </span>
                    </span>
                  </button>
                ))}
              </div>
              <div className="grid gap-2 pt-2 sm:grid-cols-2">
                <Switch checked={draft.largeText} onChange={(v) => set({ largeText: v })} label={t("onb.q6.large")} />
                <Switch checked={draft.readAloud} onChange={(v) => set({ readAloud: v })} label={t("onb.q6.read")} />
              </div>
            </>
          )}
        </div>
        </main>

        <div className="fixed inset-x-0 bottom-0 z-20 border-t-2 border-brume bg-white/95 backdrop-blur lg:right-[460px] xl:right-[540px]">
          <div className="mx-auto flex max-w-2xl items-center justify-between gap-3 px-5 py-4">
            <button
              type="button"
              onClick={() => (step === 0 ? router.push("/") : setStep(step - 1))}
              className={buttonVariants({ variant: "secondary", size: "lg" })}
            >
              <ArrowLeft size={18} aria-hidden />
              {t("onb.back")}
            </button>
            <span className="hidden text-sm text-none md:block">{canNext ? t("onb.hint.enter") : ""}</span>
            {canSkip && (
              <button type="button" onClick={skip} className="min-h-11 px-2 font-semibold text-encre underline-offset-2 hover:underline">
                {t("onb.skip")}
              </button>
            )}
            <button
              type="button"
              disabled={!canNext}
              onClick={next}
              className={cn(buttonVariants({ size: "lg" }), "min-w-44 font-display uppercase tracking-wide", canNext && "anim-pop-in")}
            >
              {step === 5 ? t("onb.finish") : t("onb.next")}
              <ArrowRight size={18} aria-hidden />
            </button>
          </div>
        </div>
      </div>

      <PlanCard draft={draft} step={step} t={t} />
    </div>
  );
}

function Reveal({ profile, today, t, onGo }: { profile: Profile; today: string; t: (k: I18nKey, v?: Record<string, string | number>) => string; onGo: () => void }) {
  const steps = plan(profile, journeys, facts, today);
  const next = upcomingDeadlines(steps, 20).find((s) => s.dueDate! >= today) ?? upcomingDeadlines(steps, 1)[0];
  const pairs = sourcedPairs(countryPacks[profile.nationality]);
  const pair = pairs.find((p) => p.termId === "ameli") ?? pairs[0];
  const pairTerm = pair ? glossary.find((g) => g.id === pair.termId) : undefined;
  const country = countryName(profile.nationality, profile.language);
  const shortLocal = pair ? pair.local.split(" (")[0] : "";
  return (
    <main className="guilloche relative grid min-h-dvh place-items-center overflow-hidden bg-nuit px-5 py-16 text-white">
      <div className="tricolore absolute inset-x-0 top-0 h-1.5" aria-hidden />
      <div className="absolute -left-20 top-10 size-80 rounded-full bg-encre/35 blur-3xl" aria-hidden />
      <div className="absolute -right-20 bottom-0 size-80 rounded-full bg-rouge/25 blur-3xl" aria-hidden />
      <div className="relative flex max-w-xl flex-col items-center text-center">
        <Mascot size={72} mood="cheer" className="anim-float mb-8" />
        {pairTerm ? (
          <StampReveal french={pairTerm.fr} plain={shortLocal} caption={translate(profile.language, "words.closest", { country })} />
        ) : (
          <StampReveal french="Préfecture" plain="the State's office in your area" />
        )}
        <h1 className="anim-rise delay-4 mt-12 font-display text-3xl font-extrabold text-white sm:text-4xl">{t("reveal.ready", { n: steps.length })}</h1>
        <p className="anim-rise delay-4 mt-2 text-lg text-encre-clair">
          {next?.dueDate ? t("reveal.next", { date: formatDate(next.dueDate, profile.language === "fr" ? "fr-FR" : "en-GB") }) : t("reveal.nodeadline")}
        </p>
        <button type="button" onClick={onGo} className={cn(buttonVariants({ variant: "rouge", size: "lg" }), "anim-rise delay-5 mt-8 min-w-56 font-display uppercase tracking-wide")}>
          {t("reveal.go")}
          <ArrowRight size={18} aria-hidden />
        </button>
      </div>
    </main>
  );
}

/** Live preview that fills in and gets stamped as the person answers. Not an official document. */
function PlanCard({ draft, step, t }: { draft: Draft; step: number; t: (k: I18nKey, v?: Record<string, string | number>) => string }) {
  const locale = draft.language === "fr" ? "fr-FR" : "en-GB";
  const rows: { label: string; value?: React.ReactNode; active: boolean }[] = [
    { label: t("onb.card.lang"), value: draft.language === "fr" ? "Français" : "English", active: step === 0 },
    {
      label: t("onb.card.journey"),
      value: draft.choice ? (
        <span className="inline-flex items-center gap-2">
          <Pictogram name={CHOICE_ICON[draft.choice]} size={22} />
          {t(`onb.q2.${draft.choice}` as I18nKey)}
        </span>
      ) : undefined,
      active: step === 1,
    },
    {
      label: t("onb.card.country"),
      value: draft.nationality ? (
        <span className="inline-flex items-center gap-2">
          <CountryBadge code={draft.nationality} className="h-6 min-w-8 text-xs" />
          {countryName(draft.nationality, draft.language)}
        </span>
      ) : undefined,
      active: step === 2,
    },
    { label: t("onb.card.arrival"), value: draft.arrivalDate ? formatDate(draft.arrivalDate, locale) : undefined, active: step === 3 },
    { label: t("onb.card.city"), value: draft.city?.trim() || (draft.region ? t(draft.region === "lille" ? "onb.q5.lille" : "onb.q5.other") : undefined), active: step === 4 },
    { label: t("onb.card.mode"), value: draft.uiMode ? t(`onb.q6.${draft.uiMode}` as I18nKey) : undefined, active: step === 5 },
  ];
  const stamps = [
    draft.nationality && countryPacks[draft.nationality] ? { text: `${t("onb.card.stamp.country")} · ${draft.nationality}`, cls: "text-encre -rotate-6" } : null,
    draft.arrivalDate ? { text: `${t("onb.card.stamp.arrival")} ${draft.arrivalDate.slice(5).split("-").reverse().join(".")}`, cls: "text-rouge rotate-3" } : null,
    draft.region === "lille" ? { text: "Lille", cls: "text-nuit -rotate-12" } : null,
  ].filter(Boolean) as { text: string; cls: string }[];

  return (
    <aside className="guilloche sticky top-0 hidden h-dvh flex-col justify-center overflow-hidden bg-nuit px-10 lg:flex" aria-label={t("onb.card.title")}>
      <div className="absolute -right-24 -top-24 size-72 rounded-full bg-encre/30 blur-3xl" aria-hidden />
      <div className="absolute -bottom-24 -left-10 size-72 rounded-full bg-rouge/20 blur-3xl" aria-hidden />

      <div className="relative mx-auto w-full max-w-sm" style={{ perspective: 1200 }}>
        <div className="anim-float relative rotate-[-2deg] overflow-hidden rounded-3xl bg-[#fbfaf6] shadow-[0_30px_60px_-20px_rgba(0,0,0,.6)]" style={{ animationDuration: "6s" }}>
          <div className="tricolore h-2" aria-hidden />
          <div className="paper-grid relative p-6">
            <div className="flex items-center justify-between">
              <LogoMark size={30} />
              <span className="font-display text-[11px] font-extrabold uppercase tracking-[0.25em] text-none">{t("onb.card.title")}</span>
            </div>
            <dl className="mt-5 space-y-2.5">
              {rows.map((r) => (
                <div key={r.label} className={cn("rounded-xl border-2 px-3 py-2 transition-all duration-300", r.active ? "border-encre bg-white shadow-[0_3px_0_var(--encre)]" : "border-transparent")}>
                  <dt className="text-[11px] font-bold uppercase tracking-wider text-none">{r.label}</dt>
                  <dd className="mt-0.5 min-h-6 font-display font-bold text-nuit">
                    {r.value ? <span key={String(typeof r.value === "string" ? r.value : r.label + step)} className="anim-pop-in inline-block">{r.value}</span> : <span className="inline-block h-2.5 w-24 rounded-full bg-brume" />}
                  </dd>
                </div>
              ))}
            </dl>
            <div className="mt-4 flex min-h-16 flex-wrap items-center justify-center gap-4 rounded-xl border-2 border-dashed border-brume px-3 py-3" aria-hidden>
              {stamps.map((st) => (
                <span key={st.text} className={cn("stamp anim-stamp text-base uppercase", st.cls)}>
                  {st.text}
                </span>
              ))}
            </div>
          </div>
        </div>
        <p className="mt-6 text-center text-sm text-white/60">{t("onb.card.note")}</p>
      </div>
    </aside>
  );
}
