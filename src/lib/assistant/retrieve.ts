/**
 * Retrieval for the assistant. Pure and deterministic: the browser and the server
 * run it on the same question and get the same snippets, with the same ids.
 * Snippets come only from the registry (glossary, country packs, journey steps,
 * facts). A fact marked toVerify never carries its figure.
 */
import type { Equivalent, GlossaryTerm, JourneyId, Step } from "../contracts";
import { allSteps, facts, glossary, journeys } from "../content";
import { factDisplay, getFact, resolveText, showFigure } from "../facts";
import { stripAccents } from "../engine/fuzzy";
import { compare } from "../country/intel";
import { countryName } from "../countries";
import { civilDocsInFrench } from "../countryDocs";
import { matchTopics } from "./topics";
import { personalSnippets, type PlanSummary } from "./context";

export type SnippetKind = "topic" | "mine" | "term" | "compare" | "nocompare" | "step" | "fact" | "country-docs";

export type Snippet = {
  /** Stable id: "term:caf", "step:s06-vlsts", "fact:vlsts.deadline"... */
  id: string;
  kind: SnippetKind;
  /** Plain text the model may reword. Never contains a figure from a toVerify fact. */
  text: string;
  /** Where a person can check it. */
  sourceUrl?: string;
  sourceLabel?: string;
  checkedOn?: string;
  /** The registry object behind it, for the interface. */
  ref: string;
  status?: Equivalent["status"];
};

export type RetrieveContext = {
  journey?: JourneyId;
  nationality?: string;
  locale?: "en" | "fr";
  /** The person's plan, only when they let Ask Alouette AI use it. */
  plan?: PlanSummary;
};

const STOP = new Set(
  (
    "the a an and or of to in on for with from at by is are was be do does did i me my you your we our it this that what which who how when where why can could should would will " +
    "need get have has there their them about into than then also just still any some much many more most very please hello hi thanks thank " +
    "french france explain tell understand know information help " +
    "le la les un une des du de d l et ou a au aux en dans sur pour par avec est sont je j me mon ma mes vous votre vos nous notre il elle ce cette que qui quoi comment quand ou pourquoi " +
    "faire fait dois doit peux peut besoin merci bonjour"
  ).split(" "),
);

export function tokens(text: string): string[] {
  return stripAccents(text)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .split(" ")
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

function norm(s: string): string {
  return stripAccents(s).toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}

/** Whole-word (or whole-phrase) match of a key inside a normalised text. */
function hasPhrase(hay: string, key: string): boolean {
  if (key.length < 3) return false;
  return ` ${hay} `.includes(` ${key} `);
}

function matchTerms(question: string): GlossaryTerm[] {
  const q = norm(question);
  const scored = glossary
    .map((t) => {
      const keys = [t.fr, t.id.replace(/-/g, " "), ...t.aliases, ...t.forms].map(norm);
      const score = keys.reduce((s, k) => (hasPhrase(q, k) ? Math.max(s, k.length) : s), 0);
      return { t, score };
    })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  // Drop a term whose key is inside a longer matched term ("attestation" in "attestation d'hebergement").
  const out: GlossaryTerm[] = [];
  for (const { t } of scored) {
    const inside = out.some((o) => norm(o.fr).includes(norm(t.fr)) && o.id !== t.id);
    if (!inside) out.push(t);
  }
  return out.slice(0, 3);
}

function stepText(s: Step): string {
  return resolveText(`${s.title.standard}. ${s.why.standard} ${s.how.standard.join(" ")} ${s.where.label}`);
}

function scoreStep(s: Step, words: string[], termIds: string[]): number {
  const title = new Set(tokens(s.title.standard + " " + s.title.guided));
  const body = new Set(tokens(stepText(s) + " " + s.why.guided));
  let score = 0;
  for (const w of words) {
    if (title.has(w)) score += 3;
    else if (body.has(w)) score += 1;
  }
  for (const id of termIds) if (s.words.includes(id)) score += 4;
  return score;
}

const TRANSLATION_WORDS = ["translation", "translate", "traduction", "traduire", "traducteur", "birth", "naissance", "certificate"];

/** Drop trailing full stops. One pass, no quantified pattern. */
function stripTrailingDots(s: string): string {
  let end = s.length;
  while (end > 0 && s.charCodeAt(end - 1) === 46) end--;
  return s.slice(0, end);
}

/** "a; b" without doubled full stops. */
const joinList = (xs: string[]) => xs.map((x) => stripTrailingDots(x.trim())).filter(Boolean).join("; ") || "none listed";

export function retrieve(question: string, ctx: RetrieveContext = {}): Snippet[] {
  const q = question.slice(0, 600);
  const words = tokens(q);
  if (!words.length && !q.trim()) return [];
  const out: Snippet[] = [];
  const add = (s: Snippet) => {
    if (!out.some((x) => x.id === s.id)) out.push(s);
  };

  // 0. Everyday topics: a short orientation and the official page.
  const topicHits = matchTopics(q);
  const l = ctx.locale === "fr" ? "fr" : "en";
  for (const t of topicHits)
    add({ id: `topic:${t.id}`, kind: "topic", ref: t.id, text: `${t.title[l]}: ${t.text[l]}`, sourceUrl: t.sourceUrl, sourceLabel: t.sourceLabel, checkedOn: t.checkedOn });

  // 1. Glossary terms named in the question, then those the topics lean on.
  const terms = matchTerms(q);
  for (const t of topicHits)
    for (const id of t.terms) {
      const g = glossary.find((x) => x.id === id);
      if (g && !terms.some((x) => x.id === id) && terms.length < 5) terms.push(g);
    }
  for (const t of terms) add({ id: `term:${t.id}`, kind: "term", ref: t.id, text: `${t.fr}: ${t.plain.standard}` });

  // 2. The country comparison for each term, or an honest "no comparison".
  const country = (ctx.nationality ?? "").toUpperCase();
  const cName = country ? countryName(country, ctx.locale ?? "en") : "";
  if (country) {
    for (const t of terms) {
      const r = compare(t.fr, country);
      if (r.kind === "equivalent" || r.kind === "related") {
        const e = r.equivalent;
        const via = r.kind === "related" ? ` (through ${r.via.fr}, the broader French term)` : "";
        const sure = e.status === "sourced" ? "with a source" : "draft, not yet reviewed by a person from that country";
        add({
          id: `cmp:${t.id}`,
          kind: "compare",
          ref: t.id,
          status: e.status,
          sourceUrl: e.sourceUrl,
          text: `Closest in ${cName} to ${t.fr}${via}: ${e.local} (${sure}). Same: ${joinList(e.same)}. Different: ${joinList(e.differences)}. Closest equivalent, not identical.`,
        });
      } else if (r.kind === "glossary") {
        add({ id: `nocmp:${t.id}`, kind: "nocompare", ref: t.id, text: `Alouette has no comparison for ${t.fr} in ${cName} yet.${r.kind === "glossary" && r.note ? " " + r.note : ""}` });
      }
    }
  }

  // 3. Steps: only the person's own journey when it has a match (another journey's
  // step, such as a student one for a worker, would be about someone else). Any
  // journey only when nothing else answered: no own step and no topic.
  const termIds = terms.map((t) => t.id);
  const own = ctx.journey ? journeys[ctx.journey]?.steps ?? [] : [];
  const rank = (steps: Step[]) =>
    steps
      .map((s) => ({ s, score: scoreStep(s, words, termIds) }))
      .filter((x) => x.score >= 3)
      .sort((a, b) => b.score - a.score)
      .slice(0, 3);
  const ownRanked = rank(own);
  const ranked = ownRanked.length ? ownRanked : topicHits.length && ctx.journey ? [] : rank(allSteps());
  for (const { s } of ranked)
    add({ id: `step:${s.id}`, kind: "step", ref: s.id, text: stepText(s), sourceUrl: s.where.url, sourceLabel: s.where.label });

  // 3b. The person's own plan: where they are on the matched steps, and more when asked.
  for (const p of personalSnippets(q, ctx.plan, ranked.map((r) => r.s.id), l)) add(p);

  // 4. Facts the topics cite, facts cited by those steps, then facts whose statement matches the question.
  const factIds = new Set<string>();
  for (const t of topicHits) for (const f of t.facts) factIds.add(f);
  for (const { s } of ranked) for (const f of s.facts) factIds.add(f);
  // The loose match only when no topic or step answered: two shared words is weak evidence.
  if (!topicHits.length && !ranked.length)
    for (const f of facts) {
      const st = new Set(tokens(f.statement));
      const hits = words.filter((w) => st.has(w)).length;
      if (hits >= 2) factIds.add(f.id);
    }
  let nFacts = 0;
  for (const id of factIds) {
    const f = getFact(id);
    if (!f || nFacts >= 6) continue;
    nFacts++;
    const figure = showFigure(f) ? ` Figure: ${factDisplay(f)}.` : " The figure is still being checked: see the official page.";
    add({ id: `fact:${f.id}`, kind: "fact", ref: f.id, text: `${f.statement}${figure}`, sourceUrl: f.sourceUrl, sourceLabel: f.sourceLabel, checkedOn: f.checkedOn });
  }

  // 5. Civil documents and translation for the person's country.
  if (country && words.some((w) => TRANSLATION_WORDS.includes(w))) {
    const fr = civilDocsInFrench(country);
    const text =
      fr === true
        ? `Birth certificates from ${cName} usually come in French, so a sworn translation is usually not needed. This rule is still to be checked.`
        : fr === false
          ? `Birth certificates from ${cName} are usually not in French: a sworn translation is usually needed.`
          : `Alouette does not know whether birth certificates from ${cName} come in French: plan for a sworn translation unless yours is in French.`;
    add({ id: `docs:${country}`, kind: "country-docs", ref: country, text });
  }

  return out;
}

/** Look a snippet up again by id (the server sends ids; the browser rebuilds the snippet). */
export function snippetsById(question: string, ctx: RetrieveContext, ids: string[]): Snippet[] {
  const all = retrieve(question, ctx);
  return ids.map((id) => all.find((s) => s.id === id)).filter((s): s is Snippet => !!s);
}
