"use client";
import { useEffect, useMemo, useState } from "react";
import { ArrowRight, Clock, ExternalLink, Loader2, LocateFixed, MapPin, Navigation, Phone, Search } from "lucide-react";
import { useAppStore } from "@/store/useAppStore";
import { useT } from "@/store/hooks";
import { categoryOf } from "@/lib/engine/categories";
import { DEFAULT_CATS, PLACE_CAT_IDS, directionsUrl, formatHours, type Place, type PlaceCat } from "@/lib/places/places";
import { PlaceMap } from "@/components/PlaceMap";
import { buttonVariants } from "@/components/ui/button";
import { cn } from "@/lib/cn";
import { formatChecked } from "@/lib/facts";

type Geo = { label: string; city: string; postcode: string; citycode: string; depcode: string; lat: number; lon: number };
type State = { phase: "idle" } | { phase: "loading" } | { phase: "error"; message: string } | { phase: "done"; places: Place[]; counts: Record<string, number>; failed: string[] };

async function getJson<T>(url: string): Promise<T> {
  const r = await fetch(url);
  const j = await r.json().catch(() => null);
  if (!r.ok) throw new Error((j as { error?: { message?: string } } | null)?.error?.message ?? "error");
  return j as T;
}

export default function MapPage() {
  const t = useT();
  const profile = useAppStore((s) => s.profile)!;
  const locale = profile.language;
  const who = categoryOf(profile.journey);
  const suggested = DEFAULT_CATS[who];
  const [q, setQ] = useState(profile.city ?? "");
  const [choices, setChoices] = useState<Geo[]>([]);
  const [where, setWhere] = useState<Geo | null>(null);
  const [cats, setCats] = useState<PlaceCat[]>(suggested);
  const [state, setState] = useState<State>({ phase: "idle" });
  const [geoNote, setGeoNote] = useState("");
  const [picked, setPicked] = useState<string | null>(null);

  // A category asked for by a link (Ask Cachet AI action cards: /app/map?cat=cpam) is switched on.
  useEffect(() => {
    const c = new URLSearchParams(window.location.search).get("cat");
    if (!c || !(PLACE_CAT_IDS as string[]).includes(c)) return;
    const id = window.setTimeout(() => setCats((cs) => (cs.includes(c as PlaceCat) ? cs : [c as PlaceCat, ...cs])), 0);
    return () => window.clearTimeout(id);
  }, []);

  const load = async (g: Geo, cs: PlaceCat[]) => {
    setWhere(g);
    setChoices([]);
    if (!cs.length) return setState({ phase: "done", places: [], counts: {}, failed: [] });
    setState({ phase: "loading" });
    try {
      const params = new URLSearchParams({ dep: g.depcode, city: g.citycode, lat: String(g.lat), lon: String(g.lon), cats: cs.join(",") });
      const j = await getJson<{ places: Place[]; counts: Record<string, number>; failed: string[] }>(`/api/places?${params}`);
      setState({ phase: "done", ...j });
    } catch (e) {
      setState({ phase: "error", message: (e as Error).message });
    }
  };

  const search = async () => {
    const text = q.trim();
    if (text.length < 2) return;
    setGeoNote("");
    setState({ phase: "loading" });
    try {
      const { results } = await getJson<{ results: Geo[] }>(`/api/places/geocode?${new URLSearchParams({ q: text })}`);
      if (!results.length) return setState({ phase: "error", message: t("map.notfound") });
      if (results.length === 1 || results[0].label.toLowerCase().startsWith(text.toLowerCase())) return load(results[0], cats);
      setChoices(results);
      setState({ phase: "idle" });
    } catch (e) {
      setState({ phase: "error", message: (e as Error).message });
    }
  };

  const locate = () => {
    if (!("geolocation" in navigator)) return setGeoNote(t("map.locate.none"));
    setGeoNote(t("map.locate.asking"));
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        void (async () => {
          setGeoNote("");
          setState({ phase: "loading" });
          try {
            const lat = Math.round(pos.coords.latitude * 1000) / 1000;
            const lon = Math.round(pos.coords.longitude * 1000) / 1000;
            const { results } = await getJson<{ results: Geo[] }>(`/api/places/geocode?${new URLSearchParams({ lat: String(lat), lon: String(lon) })}`);
            if (!results[0]) return setState({ phase: "error", message: t("map.notfound") });
            // Keep the rounded position for distances, and the town for the search box.
            setQ(results[0].city);
            await load({ ...results[0], lat, lon, label: results[0].city }, cats);
          } catch (e) {
            setState({ phase: "error", message: (e as Error).message });
          }
        })();
      },
      () => setGeoNote(t("map.locate.denied")),
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 600_000 },
    );
  };

  const toggle = (c: PlaceCat) => {
    const next = cats.includes(c) ? cats.filter((x) => x !== c) : [...cats, c];
    setCats(next);
    if (where) void load(where, next);
  };

  const places = useMemo(() => (state.phase === "done" ? state.places : []), [state]);
  const origin = where ? { lat: where.lat, lon: where.lon } : undefined;
  const pick = (id: string) => {
    setPicked(id);
    document.getElementById(`place-${id}`)?.scrollIntoView({ behavior: "smooth", block: "center" });
  };

  return (
    <div className="space-y-6">
      <header>
        <h1 className="font-display text-3xl font-extrabold sm:text-4xl">{t("map.title")}</h1>
        <p className="mt-1 max-w-2xl text-lg text-graphite">{t("map.sub")}</p>
      </header>

      <form
        role="search"
        onSubmit={(e) => {
          e.preventDefault();
          void search();
        }}
        className="space-y-3"
      >
        <label htmlFor="map-q" className="block font-semibold text-nuit">
          {t("map.search.label")}
        </label>
        <div className="flex flex-wrap gap-2">
          <div className="relative min-w-0 flex-1">
            <Search size={18} className="absolute left-3 top-1/2 -translate-y-1/2 text-none" aria-hidden />
            <input
              id="map-q"
              value={q}
              onChange={(e) => setQ(e.target.value)}
              autoComplete="address-level2"
              maxLength={80}
              className="h-12 w-full rounded-xl border-2 border-brume bg-white pl-10 pr-3 text-lg text-nuit outline-none focus:border-encre"
            />
          </div>
          <button type="submit" className={buttonVariants({ size: "lg" })}>
            {t("map.search.btn")} <ArrowRight size={16} aria-hidden />
          </button>
          <button type="button" onClick={locate} className={buttonVariants({ variant: "secondary", size: "lg" })}>
            <LocateFixed size={16} aria-hidden /> {t("map.locate")}
          </button>
        </div>
        <p className="text-sm text-none">{t("map.privacy")}</p>
        {geoNote && (
          <p role="status" className="text-sm font-semibold text-warn">
            {geoNote}
          </p>
        )}
        {choices.length > 0 && (
          <div>
            <p className="font-semibold text-nuit">{t("map.choose")}</p>
            <ul className="mt-2 flex flex-wrap gap-2">
              {choices.map((c) => (
                <li key={c.citycode + c.postcode}>
                  <button type="button" onClick={() => void load(c, cats)} className="min-h-11 rounded-full border border-brume bg-white px-4 font-semibold text-nuit hover:border-encre">
                    {c.label}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        )}
      </form>

      <fieldset>
        <legend className="font-semibold text-nuit">{t("map.cats")}</legend>
        <div className="mt-2 flex flex-wrap gap-2">
          {PLACE_CAT_IDS.map((c) => (
            <button
              key={c}
              type="button"
              aria-pressed={cats.includes(c)}
              onClick={() => toggle(c)}
              className={cn(
                "min-h-10 rounded-full border-2 px-3 text-[15px] font-semibold",
                cats.includes(c) ? "border-encre bg-encre text-white" : "border-brume bg-white text-nuit hover:border-encre-clair",
              )}
            >
              {t(`map.cat.${c}`)}
              {suggested.includes(c) && <span className="sr-only"> ({t("map.foryou.short")})</span>}
            </button>
          ))}
        </div>
      </fieldset>

      <div aria-live="polite">
        {state.phase === "idle" && !where && <p className="rounded-[var(--radius-card)] border border-brume bg-white p-5 text-graphite">{t("map.none")}</p>}
        {state.phase === "loading" && (
          <p role="status" className="flex items-center gap-2 text-graphite">
            <Loader2 size={18} className="animate-spin" aria-hidden /> {t("map.loading")}
          </p>
        )}
        {state.phase === "error" && (
          <p role="alert" className="rounded-[var(--radius-card)] bg-bad-bg p-4 font-semibold text-bad">
            {state.message === "error" ? t("map.error") : state.message}
          </p>
        )}
      </div>

      {state.phase === "done" && where && (
        <div className="space-y-4">
          <p className="font-semibold text-nuit">{t("map.results", { n: places.length, place: where.label })}</p>
          {state.failed.length > 0 && <p className="text-sm text-warn">{t("map.partial")}</p>}
          <PlaceMap places={places} origin={origin} onPick={pick} />
          {cats
            .filter((c) => !state.counts[c])
            .map((c) => (
              <p key={c} className="text-sm text-graphite">
                {t("map.empty", { cat: t(`map.cat.${c}`) })}
              </p>
            ))}
          <ol className="space-y-3">
            {places.map((p, i) => (
              <li
                key={p.id}
                id={`place-${p.id}`}
                className={cn("scroll-mt-24 rounded-[var(--radius-card)] border bg-white p-4 sm:p-5", picked === p.id ? "border-encre" : "border-brume")}
              >
                <div className="flex items-start gap-3">
                  <span className="grid size-8 shrink-0 place-items-center rounded-full bg-nuit text-sm font-bold text-white" aria-hidden>
                    {i + 1}
                  </span>
                  <div className="min-w-0 flex-1">
                    <p className="text-sm font-semibold text-encre">{t(`map.cat.${p.cat}`)}</p>
                    <h2 className="font-display text-lg font-bold leading-tight text-nuit">{p.name}</h2>
                    <p className="mt-1 text-[15px] text-graphite">{t(`map.why.${p.cat}`)}</p>
                    {suggested.includes(p.cat) && <p className="mt-1 text-sm font-semibold text-ok">{t("map.foryou", { who: t(`cat.${who}`) })}</p>}
                    <p className="mt-2 flex items-start gap-1.5 text-[15px] text-nuit">
                      <MapPin size={16} className="mt-0.5 shrink-0 text-none" aria-hidden />
                      <span>
                        {p.address}, {p.postcode} {p.city}
                        {p.km !== undefined && <span className="text-graphite"> · {t("map.km", { km: p.km.toLocaleString(locale === "fr" ? "fr-FR" : "en-GB") })}</span>}
                      </span>
                    </p>
                    <div className="mt-2 rounded-lg bg-papier p-3">
                      <p className="flex items-center gap-1.5 text-sm font-bold text-nuit">
                        <Clock size={14} aria-hidden /> {t("map.hours.title")}
                      </p>
                      {p.hours.length ? (
                        <ul className="mt-1 space-y-0.5 text-[15px] text-nuit">
                          {p.hours.map((h, k) => (
                            <li key={k}>{formatHours(h, locale)}</li>
                          ))}
                        </ul>
                      ) : (
                        <p className="mt-1 text-[15px] text-graphite">{t("map.hours.none")}</p>
                      )}
                      {p.hoursNote && <p className="mt-1 text-sm text-graphite">{p.hoursNote}</p>}
                      <p className="mt-1 text-xs text-none">{p.updatedOn ? t("map.hours.source", { date: formatChecked(p.updatedOn) }) : t("map.hours.source.nodate")}</p>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {p.phone && (
                        <a href={`tel:${p.phone.replace(/\s/g, "")}`} className={buttonVariants({ variant: "secondary", size: "sm" })}>
                          <Phone size={14} aria-hidden /> {p.phone}
                        </a>
                      )}
                      {p.lat !== undefined && p.lon !== undefined && (
                        <a href={directionsUrl({ lat: p.lat, lon: p.lon }, origin)} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                          <Navigation size={14} aria-hidden /> {t("map.directions")}
                        </a>
                      )}
                      {p.website && (
                        <a href={p.website} target="_blank" rel="noopener noreferrer" className={buttonVariants({ variant: "secondary", size: "sm" })}>
                          {t("map.website")} <ExternalLink size={14} aria-hidden />
                        </a>
                      )}
                      {p.sourceUrl && (
                        <a href={p.sourceUrl} target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-1 px-2 text-sm font-semibold text-encre hover:underline">
                          {t("map.entry")} <ExternalLink size={12} aria-hidden />
                        </a>
                      )}
                    </div>
                  </div>
                </div>
              </li>
            ))}
          </ol>
        </div>
      )}
    </div>
  );
}
