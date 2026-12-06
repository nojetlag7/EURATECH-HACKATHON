"use client";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect } from "react";
import { CalendarCheck, Route, BookOpenText, UserRound, ScanSearch, Mail, MessageCircleQuestion, MapPinned, Handshake, Languages } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useHydrated, useMode, useT } from "@/store/hooks";
import { Brand, LogoMark } from "./Logo";
import { Disclaimer } from "./Disclaimer";
import { cn } from "@/lib/cn";
import type { UiMode } from "@/lib/contracts";
import { journeys } from "@/lib/content";

const NAV = [
  { href: "/app", key: "nav.today", Icon: CalendarCheck },
  { href: "/app/path", key: "nav.path", Icon: Route },
  { href: "/app/words", key: "nav.words", Icon: BookOpenText },
  { href: "/app/ask", key: "nav.ask", Icon: MessageCircleQuestion },
  { href: "/app/me", key: "nav.me", Icon: UserRound },
] as const;
const EXTRA = [
  { href: "/app/check/student_permit_renewal_lille", key: "nav.check", Icon: ScanSearch, match: "/app/check" },
  { href: "/app/letter", key: "nav.letter", Icon: Mail, match: "/app/letter" },
  { href: "/app/map", key: "nav.map", Icon: MapPinned, match: "/app/map" },
  { href: "/app/services", key: "nav.services", Icon: Handshake, match: "/app/services" },
] as const;

function ModeSwitcher() {
  const mode = useMode();
  const setMode = useAppStore((s) => s.setMode);
  const t = useT();
  return (
    <div role="radiogroup" aria-label={t("switch.mode")} className="flex rounded-[var(--radius-btn)] border border-brume bg-white p-0.5 text-[13px] font-semibold">
      {(["guided", "standard", "expert"] as UiMode[]).map((m) => (
        <button
          key={m}
          type="button"
          role="radio"
          aria-checked={mode === m}
          onClick={() => setMode(m)}
          className={cn("min-h-9 rounded-[3px] px-3 transition-colors", mode === m ? "bg-encre text-white" : "text-nuit hover:bg-papier")}
        >
          {t(`mode.${m}`)}
        </button>
      ))}
    </div>
  );
}

function LangSwitcher() {
  const lang = useAppStore((s) => s.profile?.language ?? "en");
  const setLanguage = useAppStore((s) => s.setLanguage);
  return (
    <button
      type="button"
      onClick={() => setLanguage(lang === "en" ? "fr" : "en")}
      className="inline-flex min-h-9 items-center gap-1.5 rounded-[var(--radius-btn)] px-2.5 text-[13px] font-bold text-encre hover:bg-papier"
      aria-label={lang === "en" ? "Passer en français" : "Switch to English"}
    >
      <Languages size={16} aria-hidden />
      {lang === "en" ? "FR" : "EN"}
    </button>
  );
}

export function AppShell({ children }: { children: React.ReactNode }) {
  const t = useT();
  const pathname = usePathname();
  const router = useRouter();
  const hydrated = useHydrated();
  const profile = useAppStore((s) => s.profile);
  const isActive = (href: string) => (href === "/app" ? pathname === "/app" : pathname.startsWith(href));

  useEffect(() => {
    if (hydrated && !profile) router.replace("/start");
  }, [hydrated, profile, router]);

  if (!hydrated || !profile) {
    return (
      <div className="grid min-h-dvh place-items-center bg-papier" aria-busy>
        <div className="size-10 animate-spin rounded-full border-4 border-brume border-t-encre" />
      </div>
    );
  }

  const banner = journeys[profile.journey]?.banner;
  const showExtra = profile.journey !== "refugee-first-steps";
  const items = [
    ...NAV.map((n) => ({ href: n.href, label: t(n.key), Icon: n.Icon, active: isActive(n.href) })),
    ...(showExtra
      ? EXTRA.map((n) => ({
          href: n.href,
          label: n.key === "nav.check" ? t("check.title") : n.key === "nav.letter" ? t("letter.title") : t(n.key),
          Icon: n.Icon,
          active: pathname.startsWith(n.match),
        }))
      : []),
  ];

  return (
    <div className="flex min-h-dvh flex-col bg-papier">
      <a href="#main" className="skip-link">
        {t("skip")}
      </a>

      {/* Header: brand block and service name, then tools, then the main menu (desktop) */}
      <header className="bg-white shadow-[0_1px_0_var(--brume)]">
        <div className="tricolore h-1" aria-hidden />
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-4 py-3 sm:px-8 sm:py-4">
          <Link href="/app" className="rounded-[var(--radius-btn)]">
            <Brand title={t("brand.title")} sub={t("brand.sub")} />
          </Link>
          <div className="flex items-center gap-1 sm:gap-2">
            <div className="hidden sm:block">
              <ModeSwitcher />
            </div>
            <LangSwitcher />
          </div>
        </div>
        <div className="flex justify-center border-t border-brume py-2 sm:hidden">
          <ModeSwitcher />
        </div>
        <nav aria-label="Main" className="hidden border-t border-brume lg:block">
          <ul className="no-scrollbar mx-auto flex max-w-6xl overflow-x-auto px-4 sm:px-5">
            {items.map(({ href, label, Icon, active }) => (
              <li key={href}>
                <Link
                  href={href}
                  aria-current={active ? "page" : undefined}
                  className={cn(
                    "relative flex min-h-14 items-center gap-2 whitespace-nowrap px-3 text-[15px] font-semibold transition-colors",
                    "after:absolute after:inset-x-3 after:bottom-0 after:h-[3px] after:transition-colors",
                    active ? "text-encre after:bg-encre" : "text-nuit after:bg-transparent hover:bg-papier",
                  )}
                >
                  <Icon size={18} aria-hidden />
                  {label}
                </Link>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      {banner && (
        <div role="note" className="border-b border-warn/20 bg-warn-bg">
          <p className="mx-auto max-w-6xl px-4 py-3 font-semibold text-warn sm:px-8">{t("localonly")}</p>
        </div>
      )}

      <main id="main" className="mx-auto w-full max-w-6xl flex-1 px-4 pb-32 pt-6 sm:px-8 lg:pb-16 lg:pt-8">
        {children}
      </main>
      <div className="pb-20 lg:pb-0">
        <Disclaimer />
      </div>

      {/* Floating Alouette: opens Ask Alouette AI from any page */}
      {!pathname.startsWith("/app/ask") && (
        <Link
          href="/app/ask"
          aria-label={t("nav.ask")}
          className="group fixed bottom-20 right-4 z-40 flex items-center gap-2 rounded-full border border-brume bg-white py-2 pl-2 pr-2 shadow-[0_8px_24px_rgba(11,16,69,.18)] transition-all hover:border-encre hover:pr-4 sm:right-6 lg:bottom-6"
        >
          <span className="grid size-12 place-items-center rounded-full bg-papier">
            <LogoMark size={30} />
          </span>
          <span className="hidden whitespace-nowrap pr-1 text-sm font-bold text-encre group-hover:inline sm:inline">{t("nav.ask")}</span>
        </Link>
      )}

      {/* Bottom nav (mobile and tablet) */}
      <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 border-t border-brume bg-white lg:hidden">
        <ul className="mx-auto grid max-w-lg grid-cols-5">
          {NAV.map(({ href, key, Icon }) => (
            <li key={href}>
              <Link
                href={href}
                aria-current={isActive(href) ? "page" : undefined}
                className={cn(
                  "relative flex min-h-16 flex-col items-center justify-center gap-1 text-xs font-semibold",
                  "before:absolute before:inset-x-4 before:top-0 before:h-[3px]",
                  isActive(href) ? "text-encre before:bg-encre" : "text-none",
                )}
              >
                <Icon size={22} aria-hidden />
                {key === "nav.ask" ? t("nav.ask.short") : t(key)}
              </Link>
            </li>
          ))}
        </ul>
      </nav>
    </div>
  );
}
