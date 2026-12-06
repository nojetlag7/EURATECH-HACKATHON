import { brand } from "@/config/brand";
import { cn } from "@/lib/cn";

/**
 * The Alouette emblem: a crested lark perched on a bleu-blanc-rouge bar.
 * Original drawing. Alouette is not a government service, so it never uses the
 * Marianne block or the "République française" mark: this block only borrows
 * the layout idea (emblem, name, motto) and is its own.
 */
export function LogoMark({ size = 32, dark }: { size?: number; dark?: boolean }) {
  const body = dark ? "#fff" : "var(--nuit)";
  const wing = dark ? "var(--encre-clair)" : "var(--encre)";
  const eye = dark ? "var(--nuit)" : "#fff";
  return (
    <svg width={size * 1.2} height={size} viewBox="0 0 48 40" aria-hidden className="shrink-0">
      {/* crest */}
      <path d="M29.4 7.8 24.6 3.4l8.4 2.2z" fill={body} />
      {/* tail */}
      <path d="M14 23.5 2.5 28.8l2.6-5.1L1.8 19.6 14 20.6z" fill={body} />
      {/* body and head */}
      <path
        d="M11.5 21.8c0-5.6 5.2-9.4 11.4-9.4 2.7 0 4.6-1.3 5.9-3.4 1-1.7 2.8-2.8 4.9-2.8 3.4 0 5.6 2.7 5.6 5.8 0 1-.2 2-.7 2.9C37.2 21.4 31 28.6 22.6 28.6c-6.7 0-11.1-2.6-11.1-6.8z"
        fill={body}
      />
      {/* beak */}
      <path d="m38.9 9.6 6.4 1.9-6.2 1.9z" fill={body} />
      {/* wing */}
      <path d="M16.2 19.6c4.2-2.4 10.4-2.5 14.6.2-2.7 4.4-8.6 6.3-14.3 4.9 1.6-1.4 1.5-3.6-.3-5.1z" fill={wing} />
      <circle cx="34.6" cy="10" r="1.25" fill={eye} />
      {/* legs */}
      <path d="M21.4 28.4 20.6 33.6M25.6 28.2v5.4" stroke={body} strokeWidth="1.7" strokeLinecap="round" />
      {/* perch: bleu, blanc, rouge */}
      <rect x="7" y="34" width="11.4" height="3.2" rx="1.6" fill="var(--encre)" />
      <rect x="18.4" y="34" width="11.2" height="3.2" fill="#fff" stroke={dark ? "none" : "#c9cde0"} strokeWidth="0.6" />
      <rect x="29.6" y="34" width="11.4" height="3.2" rx="1.6" fill="var(--rouge)" />
    </svg>
  );
}

/** The stacked block: emblem, name in capitals, motto. Logos are not translated. */
export function Logo({ dark, compact, className }: { dark?: boolean; compact?: boolean; className?: string }) {
  if (compact) {
    return (
      <span className={cn("inline-flex items-center gap-2", className)}>
        <LogoMark size={28} dark={dark} />
        <span className={cn("text-[19px] font-extrabold uppercase leading-none tracking-[0.04em]", dark ? "text-white" : "text-nuit")}>{brand.name}</span>
      </span>
    );
  }
  return (
    <span className={cn("inline-flex flex-col items-start leading-none", className)}>
      <LogoMark size={26} dark={dark} />
      <span className={cn("mt-1.5 text-[15px] font-extrabold uppercase tracking-[0.06em]", dark ? "text-white" : "text-nuit")}>{brand.name}</span>
      <span className={cn("mt-1 text-[10.5px] italic", dark ? "text-white/70" : "text-graphite")}>{brand.motto}</span>
    </span>
  );
}

/** Block plus the service name and its line, as in the header and footer. */
export function Brand({ title, sub, dark, className }: { title: string; sub: string; dark?: boolean; className?: string }) {
  return (
    <span className={cn("inline-flex items-center gap-4 sm:gap-5", className)}>
      <Logo dark={dark} />
      <span className="hidden min-w-0 sm:block">
        <span className={cn("block text-[19px] font-extrabold leading-tight", dark ? "text-white" : "text-nuit")}>{title}</span>
        <span className={cn("block text-[13.5px] leading-snug", dark ? "text-white/70" : "text-graphite")}>{sub}</span>
      </span>
    </span>
  );
}
