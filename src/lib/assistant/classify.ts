/**
 * Sorts a question into one of seven kinds, by fixed word lists (English and
 * French, accents and case ignored). The model never decides this: the kind
 * chooses which path answers.
 *
 *   plan     "what should I do next", "how far am I"           -> the person's plan (list)
 *   change   "add this", "I have done X", "I am stuck"          -> a proposal card (list)
 *   document "are my documents ready", "I received a letter"    -> checker / letter scanner (list)
 *   nearby   "near me", "closest"                              -> the map (list)
 *   admin    French administration the list knows              -> the list, reworded by AI
 *   current  prices, opening hours, news, "this year"          -> AI with live search
 *   general  anything else (Revolut, an email, a word)         -> AI with live search
 * Pure and client-safe.
 */
import { intentsOf, normaliseQuestion } from "./intents";

export type QuestionKind = "plan" | "change" | "document" | "nearby" | "admin" | "current" | "general";

const CURRENT = [
  "today", "right now", "currently", "current", "latest", "this year", "this week", "news", "price", "prices", "how much", "cost", "costs",
  "opening hours", "open on", "is it open", "strike", "strikes", "weather", "exchange rate", "rate today", "2026", "2027",
  "aujourd hui", "en ce moment", "actuellement", "actuel", "actuelle", "dernier", "derniere", "cette annee", "cette semaine", "actualite",
  "prix", "combien coute", "combien ca coute", "tarif", "tarifs", "horaires", "ouvert", "greve", "greves", "meteo", "taux de change",
];

/** Words that make a question about French administration, even when the list has nothing on it. */
const ADMIN = [
  "prefecture", "titre de sejour", "residence permit", "visa", "vls ts", "ofii", "caf", "apl", "cpam", "ameli", "carte vitale", "securite sociale",
  "social security", "urssaf", "impots", "tax return", "declaration de revenus", "france travail", "pole emploi", "anef",
  "naturalisation", "cerfa", "mairie", "town hall", "france services", "permis de conduire", "driving licence", "driving license",
];

const has = (n: string, words: string[]) => words.some((w) => n.includes(` ${w} `));

/**
 * `listFound`: whether the list (topics, words, steps, facts) has snippets for
 * this question. A question the list knows is "admin" unless it asks for
 * something current.
 */
export function classify(question: string, listFound: boolean): QuestionKind {
  const n = normaliseQuestion(question);
  const i = intentsOf(question);
  if (i.has("add") || i.has("done") || i.has("blocked")) return "change";
  if (i.has("next") || i.has("progress")) return "plan";
  if (i.has("check") || i.has("letter")) return "document";
  if (i.has("nearby")) return "nearby";
  if (has(n, CURRENT)) return "current";
  if (listFound || has(n, ADMIN)) return "admin";
  return "general";
}

/** Kinds answered by the AI with live search rather than by the list. */
export function usesSearch(kind: QuestionKind, listFound: boolean): boolean {
  return kind === "general" || kind === "current" || (kind === "admin" && !listFound);
}
