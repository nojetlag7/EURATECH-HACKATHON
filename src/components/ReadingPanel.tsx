"use client";
import { FileSearch, ScanText, Smartphone, TriangleAlert, RotateCcw, Lightbulb } from "lucide-react";
import type { Extraction, Verdict } from "@/lib/contracts";
import type { UploadError, ReadProgress } from "@/lib/upload";
import { useT } from "@/store/hooks";
import type { I18nKey } from "@/i18n";
import en from "@/i18n/en.json";
import { MIN_CONFIDENCE } from "@/lib/engine/checks";
import { StatusChip } from "./Chips";
import { cn } from "@/lib/cn";

const hasKey = (k: string): k is I18nKey => k in en;

/** Mean confidence of the fields the AI filled in, 0..1, or null when there are none. */
export function aiConfidence(ex: Extraction): number | null {
  const vals = Object.values(ex.fields).filter((f) => f.value !== null && f.value !== "");
  if (!vals.length) return null;
  return vals.reduce((s, f) => s + f.confidence, 0) / vals.length;
}

function Meter({ label, value }: { label: string; value: number | null }) {
  const pct = value === null ? null : Math.round(value * 100);
  return (
    <div className="min-w-0 flex-1 rounded-lg border border-brume bg-papier px-3 py-2">
      <div className="text-xs font-semibold text-graphite">{label}</div>
      <div className="mt-1 flex items-center gap-2">
        <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-brume" aria-hidden>
          {pct !== null && <div className={cn("h-full rounded-full", pct >= MIN_CONFIDENCE * 100 ? "bg-encre" : "bg-warn")} style={{ width: `${pct}%` }} />}
        </div>
        <span className="font-mono text-sm font-bold text-nuit">{pct === null ? "—" : `${pct} %`}</span>
      </div>
    </div>
  );
}

/**
 * Keeps three measures apart: how well the text was read (OCR), how sure the AI
 * is of the fields it picked out, and what the fixed rules decided.
 */
export function ReadingFacts({ ex, verdict }: { ex: Extraction; verdict?: Verdict }) {
  const t = useT();
  const r = ex.reading;
  if (!r) return null;
  const typeOff = ex.detectedType && ex.detectedType !== ex.docType && ex.detectedType !== "other" && (ex.typeConfidence ?? 0) >= MIN_CONFIDENCE;
  return (
    <div className="space-y-3 text-sm">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-graphite">
        <span className="inline-flex items-center gap-1 font-semibold text-nuit">
          {r.method === "pdf-text" ? <FileSearch size={14} aria-hidden /> : <ScanText size={14} aria-hidden />} {t(`read.method.${r.method}`)}
        </span>
        <span>· {t("read.pages", { n: r.pages })}</span>
        {r.unreadablePages.length > 0 && <span className="text-warn">· {t("read.unreadablePages", { list: r.unreadablePages.join(", ") })}</span>}
        {r.skippedPages > 0 && <span className="text-warn">· {t("read.skipped", { n: r.pages })}</span>}
      </div>
      <div className="flex flex-wrap gap-2">
        <Meter label={t("read.ocrConf")} value={r.ocrConfidence} />
        <Meter label={t("read.aiConf")} value={ex.aiUnavailable ? null : aiConfidence(ex)} />
        <div className="min-w-0 flex-1 rounded-lg border border-brume bg-papier px-3 py-2">
          <div className="text-xs font-semibold text-graphite">{t("read.rules")}</div>
          <div className="mt-1">{verdict ? <StatusChip verdict={verdict} /> : <span className="font-mono text-sm text-none">—</span>}</div>
        </div>
      </div>
      {typeOff && (
        <p className="flex gap-2 rounded-lg border border-warn/25 bg-warn-bg px-3 py-2 text-nuit">
          <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden />
          {t("read.typeMismatch", { found: t(`dtype.${ex.detectedType}` as I18nKey), expected: t(`dtype.${ex.docType}` as I18nKey) })}
        </p>
      )}
      {ex.ungrounded.length > 0 && (
        <p className="flex gap-2 rounded-lg border border-warn/25 bg-warn-bg px-3 py-2 text-nuit">
          <TriangleAlert size={16} className="mt-0.5 shrink-0 text-warn" aria-hidden /> {t("read.notInText", { list: ex.ungrounded.map((f) => f.replace(/_/g, " ")).join(", ") })}
        </p>
      )}
      {ex.textPreview && (
        <details className="rounded-lg border border-brume bg-white">
          <summary className="cursor-pointer px-3 py-2 font-semibold text-encre">{t("read.text")}</summary>
          <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-words border-t border-brume px-3 py-2 font-mono text-xs text-nuit">{ex.textPreview}</pre>
        </details>
      )}
      <p className="flex items-center gap-1.5 text-xs text-none">
        <Smartphone size={12} aria-hidden /> {t("read.onDevice")}
      </p>
    </div>
  );
}

/** What went wrong, in plain words, with tips for a clearer photo and a way to try again. */
export function ReadErrorBox({ err, onRetry }: { err: UploadError; onRetry?: () => void }) {
  const t = useT();
  const key = `read.err.${err.code}`;
  const showTips = ["UNREADABLE", "FAILED", "AI_ERROR"].includes(err.code) || (err.reading?.ocrConfidence ?? 1) < 0.7;
  return (
    <div className="space-y-2 rounded-lg border border-none/30 bg-none-bg px-3 py-3 text-sm text-nuit" role="alert">
      <p className="font-semibold">{hasKey(key) ? t(key) : err.message}</p>
      {err.reading && err.reading.unreadablePages.length > 0 && <p className="text-graphite">{t("read.unreadablePages", { list: err.reading.unreadablePages.join(", ") })}</p>}
      {showTips && (
        <div>
          <p className="inline-flex items-center gap-1 font-semibold">
            <Lightbulb size={14} className="text-encre" aria-hidden /> {t("read.tips.title")}
          </p>
          <ul className="mt-1 list-inside list-disc space-y-0.5 text-graphite">
            <li>{t("read.tips.1")}</li>
            <li>{t("read.tips.2")}</li>
            <li>{t("read.tips.3")}</li>
          </ul>
        </div>
      )}
      {onRetry && (
        <button type="button" onClick={onRetry} className="inline-flex min-h-9 items-center gap-1.5 font-semibold text-encre hover:underline">
          <RotateCcw size={14} aria-hidden /> {t("read.again")}
        </button>
      )}
    </div>
  );
}

export type ProgressState = Parameters<ReadProgress>[0];

export function progressLabel(t: ReturnType<typeof useT>, p: ProgressState | undefined): string {
  if (!p) return t("check.reading");
  if (p.stage === "checking") return t("read.progress.checking");
  if (p.stage === "pdf") return t("read.progress.pdf", { page: p.page, pages: p.pages });
  if (p.stage === "ocr") return t("read.progress.ocr", { page: p.page, pages: p.pages, pct: Math.round(p.progress * 100) });
  return t("read.progress.done");
}
