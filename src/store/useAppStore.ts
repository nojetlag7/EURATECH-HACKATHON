"use client";
/**
 * The only client state. Persisted to localStorage on this device.
 * No accounts, no server copy. Export, import and erase are here.
 */
import { DEFAULT_ASSISTANT_PREFS, type AssistantPrefs } from "@/lib/assistant/context";
import { AddedTask, taskIdFor } from "@/lib/assistant/tasks";
import { create } from "zustand";
import { persist, createJSONStorage } from "zustand/middleware";
import { z } from "zod";
import {
  Extraction,
  Issue,
  LetterResult,
  Profile,
  Report,
  StepStatus,
  type Language,
  type UiMode,
} from "@/lib/contracts";
import { AMA_PROFILE, AMA_STATUSES } from "@/lib/sample";
import { facts, journeys, packs } from "@/lib/content";
import { plan } from "@/lib/journey/plan";
import { todayISO } from "@/lib/journey/dates";
import { changedFields, diffPlans, PLAN_FIELDS } from "@/lib/journey/diff";

export const LetterStep = z.object({
  id: z.string(),
  title: z.string(),
  dueDate: z.string().optional(),
  stop: z.boolean(),
  createdOn: z.string(),
  result: LetterResult,
});
export type LetterStep = z.infer<typeof LetterStep>;

/** One turn with the assistant. An answer keeps the snippet ids it was built from, not copies. */
export const ChatMessage = z.object({
  id: z.string(),
  role: z.enum(["user", "assistant"]),
  text: z.string().max(4000),
  at: z.string(),
  /** For an answer: the question it answers (snippets are rebuilt from it). */
  question: z.string().max(600).optional(),
  mode: z.enum(["rules", "ai", "handoff", "nothing", "medical", "general"]).optional(),
  /** General answers (AI with live search): where the answer comes from, and the links the search returned. */
  label: z.enum(["official", "general"]).optional(),
  sources: z.array(z.object({ title: z.string().max(200), url: z.string().max(2000) })).max(8).optional(),
  /** Sentences left out because no returned source states their figure. */
  removedFigures: z.number().int().min(0).max(50).optional(),
  /** What Cachet removed from the question before keeping it (a card number, an IBAN, a password). */
  redacted: z.array(z.enum(["number", "iban", "secret"])).optional(),
  snippetIds: z.array(z.string()).default([]),
  followUps: z.array(z.string()).default([]),
  /** Why an AI answer is not shown: off, failed, refused by the checks, busy. */
  aiNote: z.enum(["off", "error", "invalid", "busy"]).optional(),
});
export type ChatMessage = z.infer<typeof ChatMessage>;

/** The last time a profile change moved the plan: what changed, so the person can see it. */
export const PlanChangeSchema = z.object({
  on: z.string(),
  fields: z.array(z.enum(PLAN_FIELDS)),
  added: z.array(z.string()),
  removed: z.array(z.string()),
  moved: z.array(z.object({ id: z.string(), from: z.string().optional(), to: z.string().optional() })),
});

/** A conversation not used for this many days is deleted from the device. */
export const CONVERSATION_DAYS = 90;

export const Conversation = z.object({
  id: z.string(),
  title: z.string().max(80),
  createdOn: z.string(),
  messages: z.array(ChatMessage).max(80),
});
export type Conversation = z.infer<typeof Conversation>;

const Persisted = z.object({
  version: z.literal(1),
  profile: Profile.nullable(),
  statuses: z.record(z.string(), StepStatus),
  requested: z.array(z.string()),
  extractions: z.record(z.string(), z.record(z.string(), Extraction)),
  reports: z.record(z.string(), Report),
  letterSteps: z.array(LetterStep),
  recentWords: z.array(z.string()),
  profilingDismissed: z.boolean(),
  /** Problems the person reported. They reroute the plan. Device only. */
  issues: z.array(Issue).default([]),
  /** Tasks the person added from Ask Cachet AI, by pressing "Add to my plan". */
  addedTasks: z.array(AddedTask).max(40).default([]),
  /** Assistant conversations. Device only; deleted with "Erase everything", and after CONVERSATION_DAYS without use. */
  conversations: z.array(Conversation).max(30).default([]),
  /** When the person agreed that assistant questions may go to the AI service. */
  assistantConsentOn: z.string().optional(),
  /** Ask Cachet AI: use the profile and plan in answers (on by default, stays on the device unless the AI is used), and conversation memory (off by default). */
  assistantPrefs: z.object({ useProfile: z.boolean(), memory: z.boolean() }).default(DEFAULT_ASSISTANT_PREFS),
  lastChange: PlanChangeSchema.optional(),
});
type Persisted = z.infer<typeof Persisted>;

type Actions = {
  setProfile: (p: Profile) => void;
  patchProfile: (p: Partial<Profile>) => void;
  regeneratePlan: () => void;
  setStepStatus: (id: string, s: StepStatus) => void;
  requestStep: (id: string) => void;
  setExtraction: (packId: string, slot: string, e: Extraction | undefined) => void;
  setReport: (packId: string, r: Report) => void;
  addLetterStep: (l: LetterStep) => void;
  addRecentWord: (w: string) => void;
  dismissProfiling: () => void;
  addIssue: (i: Issue) => void;
  removeIssue: (id: string) => void;
  exportJson: () => string;
  importJson: (json: string) => boolean;
  eraseAll: () => void;
  loadSample: () => void;
  setMode: (m: UiMode) => void;
  setLanguage: (l: Language) => void;
  startConversation: (title: string) => string;
  addMessage: (conversationId: string, m: ChatMessage) => void;
  updateMessage: (conversationId: string, messageId: string, patch: Partial<ChatMessage>) => void;
  deleteConversation: (id: string) => void;
  clearConversations: () => void;
  setAssistantConsent: (on: boolean) => void;
  setAssistantPrefs: (p: Partial<AssistantPrefs>) => void;
  addTask: (topicId: string) => void;
  removeTask: (taskId: string) => void;
  pruneConversations: (now?: Date) => void;
  dismissChange: () => void;
};

export type AppState = Persisted & { planVersion: number } & Actions;

const empty: Persisted = {
  version: 1,
  profile: null,
  statuses: {},
  requested: [],
  extractions: {},
  reports: {},
  letterSteps: [],
  recentWords: [],
  profilingDismissed: false,
  issues: [],
  addedTasks: [],
  conversations: [],
  assistantConsentOn: undefined,
  assistantPrefs: DEFAULT_ASSISTANT_PREFS,
  lastChange: undefined,
};

const pick = (s: AppState): Persisted => ({
  version: 1,
  profile: s.profile,
  statuses: s.statuses,
  requested: s.requested,
  extractions: s.extractions,
  reports: s.reports,
  letterSteps: s.letterSteps,
  recentWords: s.recentWords,
  profilingDismissed: s.profilingDismissed,
  issues: s.issues,
  addedTasks: s.addedTasks,
  conversations: s.conversations,
  assistantConsentOn: s.assistantConsentOn,
  assistantPrefs: s.assistantPrefs,
  lastChange: s.lastChange,
});

export const useAppStore = create<AppState>()(
  persist(
    (set, get) => ({
      ...empty,
      planVersion: 0,
      setProfile: (profile) => set({ profile, planVersion: get().planVersion + 1 }),
      patchProfile: (p) => {
        const cur = get().profile;
        if (!cur) return;
        const next = { ...cur, ...p };
        const fields = changedFields(cur, next);
        if (!fields.length) {
          set({ profile: next, planVersion: get().planVersion + 1 });
          return;
        }
        // Recalculate and keep what changed, so the plan can explain itself.
        const today = todayISO();
        const opts = { statuses: get().statuses, requested: get().requested };
        const diff = diffPlans(plan(cur, journeys, facts, today, opts), plan(next, journeys, facts, today, opts));
        set({ profile: next, planVersion: get().planVersion + 1, lastChange: { on: today, fields, ...diff } });
      },
      regeneratePlan: () => set({ planVersion: get().planVersion + 1 }),
      setStepStatus: (id, s) => set({ statuses: { ...get().statuses, [id]: s } }),
      requestStep: (id) => set({ requested: [...new Set([...get().requested, id])] }),
      setExtraction: (packId, slot, e) => {
        const cur = { ...(get().extractions[packId] ?? {}) };
        if (e) cur[slot] = e;
        else delete cur[slot];
        set({ extractions: { ...get().extractions, [packId]: cur } });
      },
      setReport: (packId, r) => {
        const stepId = packs[packId]?.stepId;
        const statuses = { ...get().statuses };
        if (stepId && statuses[stepId] !== "done") statuses[stepId] = r.noBlockingIssues ? "checked" : "needs_review";
        set({ reports: { ...get().reports, [packId]: r }, statuses });
      },
      addLetterStep: (l) => set({ letterSteps: [...get().letterSteps.filter((x) => x.id !== l.id), l] }),
      addRecentWord: (w) => set({ recentWords: [w, ...get().recentWords.filter((x) => x !== w)].slice(0, 8) }),
      dismissProfiling: () => set({ profilingDismissed: true }),
      addIssue: (i) => set({ issues: [...(get().issues ?? []).filter((x) => x.id !== i.id), i] }),
      removeIssue: (id) => {
        const statuses = Object.fromEntries(Object.entries(get().statuses).filter(([k]) => !k.startsWith(`fix-${id}-`)));
        set({ issues: (get().issues ?? []).filter((x) => x.id !== id), statuses });
      },
      exportJson: () => JSON.stringify({ app: "cachet", ...pick(get()) }, null, 2),
      importJson: (json) => {
        try {
          const parsed = Persisted.safeParse(JSON.parse(json));
          if (!parsed.success) return false;
          set({ ...parsed.data, planVersion: get().planVersion + 1 });
          return true;
        } catch {
          return false;
        }
      },
      eraseAll: () => {
        set({ ...empty, planVersion: get().planVersion + 1 });
        try {
          localStorage.removeItem("cachet");
          localStorage.removeItem("cachet-onboarding");
        } catch {
          /* storage unavailable */
        }
      },
      loadSample: () =>
        set({
          ...empty,
          profile: { ...AMA_PROFILE, language: get().profile?.language ?? "en" },
          statuses: { ...AMA_STATUSES },
          profilingDismissed: true,
          planVersion: get().planVersion + 1,
        }),
      setMode: (uiMode) => get().patchProfile({ uiMode }),
      setLanguage: (language) => get().patchProfile({ language }),
      startConversation: (title) => {
        const id = `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
        const c: Conversation = { id, title: title.slice(0, 80), createdOn: new Date().toISOString(), messages: [] };
        // Newest first; keep the 30 most recent.
        set({ conversations: [c, ...get().conversations].slice(0, 30) });
        return id;
      },
      addMessage: (cid, m) =>
        set({ conversations: get().conversations.map((c) => (c.id === cid ? { ...c, messages: [...c.messages, m].slice(-80) } : c)) }),
      updateMessage: (cid, mid, patch) =>
        set({
          conversations: get().conversations.map((c) => (c.id === cid ? { ...c, messages: c.messages.map((m) => (m.id === mid ? { ...m, ...patch } : m)) } : c)),
        }),
      deleteConversation: (id) => set({ conversations: get().conversations.filter((c) => c.id !== id) }),
      clearConversations: () => set({ conversations: [] }),
      dismissChange: () => set({ lastChange: undefined }),
      setAssistantConsent: (on) => set({ assistantConsentOn: on ? new Date().toISOString().slice(0, 10) : undefined }),
      setAssistantPrefs: (p) => set({ assistantPrefs: { ...get().assistantPrefs, ...p } }),
      addTask: (topicId) => {
        const id = taskIdFor(topicId);
        const cur = get().addedTasks ?? [];
        if (cur.some((x) => x.id === id)) return;
        set({ addedTasks: [...cur, { id, topicId, addedOn: todayISO() }].slice(-40), planVersion: get().planVersion + 1 });
      },
      removeTask: (taskId) => {
        const statuses = { ...get().statuses };
        delete statuses[taskId];
        set({ addedTasks: (get().addedTasks ?? []).filter((x) => x.id !== taskId), statuses, planVersion: get().planVersion + 1 });
      },
      pruneConversations: (now = new Date()) => {
        const limit = now.getTime() - CONVERSATION_DAYS * 86_400_000;
        const lastUse = (c: Conversation) => Date.parse(c.messages.at(-1)?.at ?? c.createdOn);
        const kept = get().conversations.filter((c) => lastUse(c) >= limit);
        if (kept.length !== get().conversations.length) set({ conversations: kept });
      },
    }),
    {
      name: "cachet",
      storage: createJSONStorage(() => {
        // Node without a storage file exposes localStorage as undefined and does not throw.
        if (typeof localStorage === "undefined" || typeof localStorage.setItem !== "function") throw new Error("localStorage is not available");
        return localStorage;
      }),
      partialize: (s) => pick(s),
      version: 1,
    },
  ),
);
