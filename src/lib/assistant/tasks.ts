/**
 * Tasks the person added to their plan from Ask Alouette AI. A task is built only from
 * a topic that has an official page and a task title: the title, the explanation and
 * the link come from content/topics.json, never from the AI. A task has no date,
 * because no official fact gives one. Pure and client-safe.
 */
import { z } from "zod";
import type { JourneyId, Language, PictogramName, PlanStep } from "../contracts";
import { topicById, type Topic, type TopicCat } from "./topics";

export const AddedTask = z.object({
  id: z.string().regex(/^task-[a-z0-9-]+$/),
  topicId: z.string().max(60),
  addedOn: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});
export type AddedTask = z.infer<typeof AddedTask>;

export const taskIdFor = (topicId: string) => `task-${topicId}`;

/** A topic can become a task only with a task title and an official page. */
export const canBeTask = (t: Topic | undefined): t is Topic & { task: NonNullable<Topic["task"]>; sourceUrl: string } => !!t?.task && !!t.sourceUrl;

const ICONS: Record<TopicCat, PictogramName> = {
  admin: "folder",
  health: "heart-health",
  housing: "house",
  money: "bank",
  work: "laptop",
  education: "school",
  tax: "euro",
  transport: "bus",
  family: "people",
  emergency: "phone",
  everyday: "key",
};

const READ = { en: "Read the official page", fr: "Lisez la page officielle" } as const;
const ASK = { en: "Ask Alouette AI if a word is unclear", fr: "Demandez à Alouette AI si un mot n'est pas clair" } as const;

export function taskStep(added: AddedTask, journey: JourneyId, lang: Language, status: PlanStep["status"]): PlanStep | undefined {
  const t = topicById(added.topicId);
  if (!canBeTask(t)) return undefined;
  const l: "en" | "fr" = lang === "fr" ? "fr" : "en";
  const title = t.task[l];
  const why = t.text[l];
  return {
    id: added.id,
    journey,
    phase: "settling_in",
    icon: ICONS[t.category],
    title: { guided: title, standard: title, expert: title },
    why: { guided: why, standard: why },
    how: { guided: [READ[l], ASK[l]], standard: [READ[l], ASK[l]] },
    where: { label: t.sourceLabel ?? new URL(t.sourceUrl).hostname, url: t.sourceUrl, kind: "online" },
    bring: [],
    facts: t.facts,
    words: t.terms,
    status,
    urgency: "none",
    needsFirst: [],
    factsToShow: [],
    origin: "user",
  };
}
