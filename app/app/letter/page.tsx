"use client";
import { useRef, useState } from "react";
import Link from "next/link";
import { Upload, Loader2, OctagonAlert, CalendarClock, FileText, Copy, Check, Plus } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useT, useToday } from "@/store/hooks";
import { readLetterFile, readLetterSample, type UploadError, type LetterOutcome } from "@/lib/upload";
import { ReadErrorBox, progressLabel, type ProgressState } from "@/components/ReadingPanel";
import { HandOffBlock } from "@/components/HandOffBlock";
import { ConsentSheet } from "@/components/ConsentSheet";
import { Pictogram } from "@/components/Pictogram";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatDate } from "@/lib/journey/dates";

const SAMPLES = [
  { file: "letter-prefecture-sample.svg", key: "letter.sample1" as const },
  { file: "letter-ofii-sample.svg", key: "letter.sample2" as const },
];

export default function LetterPage() {
  const t = useT();
  const today = useToday();
  const profile = useAppStore((s) => s.profile)!;
  const patch = useAppStore((s) => s.patchProfile);
  const addLetterStep = useAppStore((s) => s.addLetterStep);
  const requestStep = useAppStore((s) => s.requestStep);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<UploadError | null>(null);
  const [outcome, setOutcome] = useState<LetterOutcome | null>(null);
  const [progress, setProgress] = useState<ProgressState | undefined>();
  const [file, setFile] = useState<string | null>(null);
  const [added, setAdded] = useState(false);
  const [copied, setCopied] = useState(false);
  const [consent, setConsent] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const result = outcome?.result ?? null;

  if (profile.journey === "refugee-first-steps")
    return (
      <div className="py-10">
        <p className="mb-6 text-center text-lg text-graphite">{t("letter.refugee")}</p>
        <HandOffBlock />
      </div>
    );

  async function run(go: () => Promise<LetterOutcome>, sample: string | null) {
    setBusy(true);
    setError(null);
    setOutcome(null);
    setAdded(false);
    setFile(sample);
    try {
      setOutcome(await go());
    } catch (e) {
      setError(e as UploadError);
    } finally {
      setBusy(false);
      setProgress(undefined);
    }
  }
  const runSample = (f: string) => run(() => readLetterSample(f, profile.explainLanguage, setProgress), f);
  const runFile = (f: File) => run(() => readLetterFile(f, profile.explainLanguage, !!profile.consentedToUploadsOn, setProgress), null);

  function addToPlan() {
    if (!result) return;
    const a = result.analysis;
    addLetterStep({
      id: `letter-${a.sender.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 24)}-${result.earliestDeadline ?? today}`,
      title: `${a.letterType}: ${a.sender}`,
      dueDate: result.earliestDeadline,
      stop: result.stop,
      createdOn: today,
      result,
    });
    if (/ofii/i.test(a.sender)) requestStep("s11-ofii");
    setAdded(true);
  }

  const a = result?.analysis;
  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{t("letter.title")}</h1>
        <p className="mt-2 max-w-2xl text-lg text-graphite">{t("letter.sub")}</p>
      </header>

      <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
        {SAMPLES.map((s) => (
          <button
            key={s.file}
            type="button"
            onClick={() => void runSample(s.file)}
            className={cn(
              "flex items-center gap-3 rounded-[var(--radius-card)] border-2 bg-white p-3 text-left transition hover:-translate-y-0.5",
              file === s.file ? "border-encre" : "border-brume hover:border-encre-clair",
            )}
          >
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src={`/samples/${s.file}`} alt="" className="h-16 w-12 shrink-0 rounded border border-brume object-cover object-top" />
            <span className="font-semibold text-nuit">{t(s.key)}</span>
          </button>
        ))}
        <button
          type="button"
          disabled={busy}
          onClick={() => (profile.consentedToUploadsOn ? inputRef.current?.click() : setConsent(true))}
          className="flex items-center gap-3 rounded-[var(--radius-card)] border-2 border-dashed border-brume bg-white p-3 text-left font-semibold text-nuit disabled:opacity-50"
        >
          <span className="grid h-16 w-12 place-items-center rounded bg-papier">
            <Upload size={20} className="text-encre" aria-hidden />
          </span>
          {t("check.upload")}
        </button>
        <input
          ref={inputRef}
          type="file"
          accept="application/pdf,image/jpeg,image/png,.pdf,.jpg,.jpeg,.png"
          className="sr-only"
          tabIndex={-1}
          aria-hidden="true"
          onChange={(e) => {
            const f = e.target.files?.[0];
            if (f) void runFile(f);
            e.target.value = "";
          }}
        />
      </div>
      <p className="text-sm text-graphite">{t("check.samples")}</p>

      {busy && (
        <div className="flex items-center gap-3 rounded-[var(--radius-card)] border border-brume bg-white p-6 text-graphite" aria-live="polite">
          <Loader2 className="animate-spin text-encre" aria-hidden /> {progressLabel(t, progress)}
        </div>
      )}
      {error && <ReadErrorBox err={error} onRetry={() => (file ? void runSample(file) : inputRef.current?.click())} />}

      {outcome?.aiUnavailable && !result?.stop && (
        <div className="space-y-3 rounded-[var(--radius-card)] border border-warn/25 bg-warn-bg p-4 text-nuit">
          <p className="font-semibold">{t("read.letterAiMissing")}</p>
          <details className="rounded-lg border border-brume bg-white">
            <summary className="cursor-pointer px-3 py-2 font-semibold text-encre">{t("read.text")}</summary>
            <pre className="max-h-72 overflow-auto whitespace-pre-wrap break-words border-t border-brume px-3 py-2 font-mono text-xs">{outcome.result.analysis.extractedText}</pre>
          </details>
        </div>
      )}

      {result && a && !(outcome?.aiUnavailable && !result.stop) && (
        <div className="space-y-5" aria-live="polite">
          {result.stop && (
            <div className="anim-rise space-y-3">
              <HandOffBlock />
              <p className="flex items-center gap-2 rounded-[var(--radius-card)] border border-bad/25 bg-bad-bg px-4 py-3 font-semibold text-bad">
                <OctagonAlert size={20} aria-hidden /> {t("letter.nodraft")}
                {result.redFlags.length > 0 && <span className="font-normal">({result.redFlags.join(", ")})</span>}
              </p>
            </div>
          )}

          {(a.sender || a.summary) && (
          <article className="anim-rise overflow-hidden rounded-2xl border border-brume bg-white">
            <div className="grid gap-px bg-brume sm:grid-cols-2">
              <div className="bg-white p-5">
                <p className="text-sm font-semibold text-none">{t("letter.sender")}</p>
                <p className="mt-1 font-display text-xl font-bold text-nuit">{a.sender}</p>
              </div>
              <div className="bg-white p-5">
                <p className="text-sm font-semibold text-none">{t("letter.type")}</p>
                <p className="mt-1 font-display text-xl font-bold text-nuit">{a.letterType}</p>
              </div>
            </div>
            <div className="space-y-5 border-t border-brume p-5 sm:p-6">
              <section>
                <h2 className="text-sm font-bold uppercase tracking-wide text-none">{t("letter.summary")}</h2>
                <p className="mt-2 text-xl leading-relaxed text-nuit">{a.summary}</p>
              </section>
              {a.actions.length > 0 && (
                <section>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-none">{t("letter.actions")}</h2>
                  <ol className="mt-2 space-y-2">
                    {a.actions.map((x, i) => (
                      <li key={x} className="flex gap-3">
                        <span className="grid size-6 shrink-0 place-items-center rounded-full bg-brume text-[13px] font-bold text-encre">{i + 1}</span>
                        <span className="text-nuit">{x}</span>
                      </li>
                    ))}
                  </ol>
                </section>
              )}
              {a.dates.length > 0 && (
                <section>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-none">{t("letter.dates")}</h2>
                  <ul className="mt-2 space-y-2">
                    {a.dates.map((d) => (
                      <li key={d.date + d.label} className="rounded-lg bg-papier p-3">
                        <p className="flex items-center gap-2 font-semibold text-nuit">
                          <CalendarClock size={18} className="text-encre" aria-hidden /> {d.label}: {formatDate(d.date)}
                        </p>
                        <p className="mt-1 text-sm italic text-graphite" lang="fr">
                          “{d.sourceSentence}”
                        </p>
                      </li>
                    ))}
                  </ul>
                </section>
              )}
              {a.requestedDocuments.length > 0 && (
                <section>
                  <h2 className="text-sm font-bold uppercase tracking-wide text-none">{t("letter.docs")}</h2>
                  <ul className="mt-2 flex flex-wrap gap-2">
                    {a.requestedDocuments.map((d) => (
                      <li key={d.label} className={cn("inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-[15px]", d.docType === "other" ? "bg-none-bg text-nuit" : "bg-papier text-nuit")}>
                        <FileText size={14} aria-hidden /> {d.label}
                        {d.docType === "other" && <span className="text-xs text-none">· {t("letter.cannotcheck")}</span>}
                      </li>
                    ))}
                  </ul>
                </section>
              )}
            </div>
            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-brume bg-papier/60 p-4 sm:px-6">
              {added ? (
                <span className="inline-flex items-center gap-2 font-semibold text-ok">
                  <Check size={18} aria-hidden /> {t("letter.added")} ·{" "}
                  <Link href="/app" className="text-encre underline">
                    {t("nav.today")}
                  </Link>
                </span>
              ) : (
                <button type="button" onClick={addToPlan} className={buttonVariants()}>
                  <Plus size={16} aria-hidden /> {t("letter.addstep")}
                </button>
              )}
            </div>
          </article>
          )}

          {result.draftReply && (
            <section className="anim-rise grid gap-4 lg:grid-cols-2">
              <div className="rounded-2xl border border-brume bg-white p-5">
                <div className="flex items-center justify-between">
                  <h2 className="font-display text-lg font-bold">{t("letter.draft")}</h2>
                  <button
                    type="button"
                    onClick={() => {
                      void navigator.clipboard.writeText(result.draftReply!.fr).catch(() => undefined);
                      setCopied(true);
                    }}
                    className={buttonVariants({ variant: "ghost", size: "sm" })}
                  >
                    {copied ? <Check size={14} aria-hidden /> : <Copy size={14} aria-hidden />} Copy
                  </button>
                </div>
                <pre lang="fr" className="mt-3 whitespace-pre-wrap rounded-lg bg-papier p-4 font-sans text-[15px] leading-relaxed text-nuit">
                  {result.draftReply.fr}
                </pre>
              </div>
              <div className="rounded-2xl border border-brume bg-white p-5">
                <h2 className="font-display text-lg font-bold">{t("letter.translation")}</h2>
                <pre className="mt-3 whitespace-pre-wrap rounded-lg bg-papier p-4 font-sans text-[15px] leading-relaxed text-graphite">{result.draftReply.translation}</pre>
              </div>
            </section>
          )}
        </div>
      )}

      {!result && !busy && (
        <div className="grid place-items-center rounded-2xl border border-dashed border-brume bg-white/60 py-14 text-center">
          <Pictogram name="mail" size={72} />
          <p className="mt-3 max-w-sm text-graphite">{t("letter.sub")}</p>
        </div>
      )}

      {consent && (
        <ConsentSheet
          onClose={() => setConsent(false)}
          onSamples={() => {
            setConsent(false);
            void runSample(SAMPLES[0].file);
          }}
          onAccept={() => {
            patch({ consentedToUploadsOn: today });
            setConsent(false);
            setTimeout(() => inputRef.current?.click(), 50);
          }}
        />
      )}
    </div>
  );
}
