"use client";
import Link from "next/link";
import { useT } from "@/store/hooks";
import { Brand } from "./Logo";
import { cn } from "@/lib/cn";

/** Site footer: brand block and the not-legal-advice line, then the links. */
export function Disclaimer({ dark = false }: { dark?: boolean }) {
  const t = useT();
  const link = cn("underline-offset-4 hover:underline", dark ? "text-white/80 hover:text-white" : "text-graphite hover:text-nuit");
  const ext = { target: "_blank", rel: "noopener noreferrer" } as const;
  return (
    <footer className={dark ? "border-t-2 border-encre-clair bg-nuit text-white/80" : "border-t-2 border-encre bg-white text-graphite"}>
      <div className="mx-auto grid max-w-6xl gap-6 px-5 py-8 sm:px-8 md:grid-cols-[auto_1fr] md:items-center md:gap-12">
        <Brand title={t("brand.title")} sub={t("brand.sub")} dark={dark} />
        <p className="max-w-3xl text-[15px] leading-relaxed">{t("footer.disclaimer")}</p>
      </div>
      <div className={dark ? "border-t border-white/15" : "border-t border-brume"}>
        <nav aria-label="Footer" className="mx-auto max-w-6xl px-5 py-4 sm:px-8">
          <ul className="flex flex-wrap items-center gap-y-2 text-[13px] [&>li+li]:before:mx-3 [&>li+li]:before:inline-block [&>li+li]:before:h-3 [&>li+li]:before:w-px [&>li+li]:before:bg-current [&>li+li]:before:align-middle [&>li+li]:before:opacity-30 [&>li+li]:before:content-['']">
            <li><a className={link} href="https://www.univ-lille.fr/international" {...ext}>{t("footer.school")}</a></li>
            <li><a className={link} href="https://www.service-public.gouv.fr" {...ext}>{t("footer.sp")}</a></li>
            <li><Link className={link} href="/legal/mentions">{t("footer.mentions")}</Link></li>
            <li><Link className={link} href="/legal/privacy">{t("footer.privacy")}</Link></li>
            <li><Link className={link} href="/legal/about">{t("footer.about")}</Link></li>
            <li><Link className={link} href="/organisations">{t("footer.orgs")}</Link></li>
          </ul>
        </nav>
      </div>
    </footer>
  );
}
