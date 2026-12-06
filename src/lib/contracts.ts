/**
 * ALL Zod schemas for Cachet. Types come from z.infer, never written twice.
 * The model reads, the code decides: AI output is parsed with these schemas,
 * and only deterministic code turns it into verdicts.
 */
import { z } from "zod";

export const ISODate = z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Use YYYY-MM-DD");
export type ISODate = z.infer<typeof ISODate>;

export const Language = z.enum(["en", "fr"]);
export type Language = z.infer<typeof Language>;

export const ExplainLanguage = z.enum(["en", "fr", "es", "ar", "zh", "pt"]);
export type ExplainLanguage = z.infer<typeof ExplainLanguage>;

export const JourneyId = z.enum([
  "student-arrival",
  "student-to-work",
  "short-to-long",
  "refugee-first-steps",
  "worker",
  "family",
  "founder",
]);
export type JourneyId = z.infer<typeof JourneyId>;

export const UiMode = z.enum(["guided", "standard", "expert"]);
export type UiMode = z.infer<typeof UiMode>;

export const Arrival = z.enum(["before", "arrived"]);
export type Arrival = z.infer<typeof Arrival>;

export const PermitNow = z.enum([
  "vlsts_student",
  /** A long-stay visa that is not for study: work, family or business. */
  "vlsts_other",
  "residence_permit",
  "short_stay_visa",
  "none_or_expired",
  "not_sure",
  "not_applicable",
]);
export type PermitNow = z.infer<typeof PermitNow>;

export const Profile = z.object({
  journey: JourneyId,
  nationality: z.string().length(2),
  euEeaCh: z.boolean(),
  arrival: Arrival,
  arrivalDate: ISODate.optional(),
  permitNow: PermitNow,
  permitExpiry: ISODate.optional(),
  region: z.enum(["lille", "other"]),
  /** Optional, typed by the person. Used for the map and to say which préfecture; never sent anywhere. */
  city: z.string().max(80).optional(),
  uiMode: UiMode,
  largeText: z.boolean(),
  readAloud: z.boolean(),
  language: Language,
  explainLanguage: ExplainLanguage,
  housing: z.enum(["tenant", "crous", "hosted"]).optional(),
  /** Self-reported, optional. Used only to explain the path, never to decide a requirement. */
  frenchLevel: z.enum(["beginner", "intermediate", "fluent"]).optional(),
  isMeansTestedScholar: z.boolean().optional(),
  resources: z.enum(["scholarship", "job", "sponsor", "own_funds"]).optional(),
  diplomaLevel: z.enum(["licence_pro", "master_equiv", "other"]).optional(),
  diplomaDate: ISODate.optional(),
  filedRenewalOn: ISODate.optional(),
  consentedToUploadsOn: ISODate.optional(),
});
export type Profile = z.infer<typeof Profile>;

/* ---------- Conditions (evaluated on the profile, by code) ---------- */

export type Condition =
  | { all: Condition[] }
  | { any: Condition[] }
  | { not: Condition }
  | { field: string; eq?: string | boolean | number; neq?: string | boolean | number; in?: (string | boolean)[]; exists?: boolean };

export const Condition: z.ZodType<Condition> = z.lazy(() =>
  z.union([
    z.object({ all: z.array(Condition) }),
    z.object({ any: z.array(Condition) }),
    z.object({ not: Condition }),
    z.object({
      field: z.string(),
      eq: z.union([z.string(), z.boolean(), z.number()]).optional(),
      neq: z.union([z.string(), z.boolean(), z.number()]).optional(),
      in: z.array(z.union([z.string(), z.boolean()])).optional(),
      exists: z.boolean().optional(),
    }),
  ]),
);

/* ---------- Facts ---------- */

export const Confidence = z.enum(["official", "secondary", "toVerify"]);
export type Confidence = z.infer<typeof Confidence>;

export const Fact = z.object({
  id: z.string(),
  statement: z.string(),
  value: z.string().optional(),
  unit: z.string().optional(),
  sourceUrl: z.string().url(),
  sourceLabel: z.string().optional(),
  sourceDate: z.string().optional(),
  checkedOn: ISODate,
  checkedBy: z.string(),
  confidence: Confidence,
  note: z.string().optional(),
});
export type Fact = z.infer<typeof Fact>;
export const FactsFile = z.array(Fact);

/* ---------- Copy, steps, journeys ---------- */

export const Copy = z.object({
  guided: z.string().min(1),
  standard: z.string().min(1),
  expert: z.string().optional(),
});
export type Copy = z.infer<typeof Copy>;

export const PictogramName = z.enum([
  "document",
  "passport",
  "phone",
  "building",
  "bank",
  "bus",
  "heart-health",
  "house",
  "clock",
  "euro",
  "stamp",
  "question",
  "folder",
  "calendar",
  "card",
  "mail",
  "school",
  "laptop",
  "key",
  "people",
  "id-card",
  "plane",
  "shield",
  "hand-off",
]);
export type PictogramName = z.infer<typeof PictogramName>;

export const DocType = z.enum([
  "passport",
  "residence_permit",
  "enrolment_certificate",
  "host_attestation",
  "proof_of_address",
  "bank_certificate",
  "rental_contract",
  "republic_commitment",
  "vlsts_visa",
  "other",
]);
export type DocType = z.infer<typeof DocType>;

export const Phase = z.enum(["before_flight", "first_week", "first_month", "settling_in"]);
export type Phase = z.infer<typeof Phase>;

export const StepStatus = z.enum(["todo", "in_progress", "checked", "done", "blocked", "needs_review"]);
export type StepStatus = z.infer<typeof StepStatus>;

export const Step = z.object({
  id: z.string(),
  journey: JourneyId,
  phase: Phase,
  icon: PictogramName,
  title: Copy,
  why: Copy,
  how: z.object({
    guided: z.array(z.string()).min(1).max(3),
    standard: z.array(z.string()).min(1),
    expert: z.array(z.string()).optional(),
  }),
  where: z.object({
    label: z.string(),
    url: z.string().url().optional(),
    kind: z.enum(["online", "in_person", "post", "phone"]),
  }),
  bring: z.array(z.object({ label: z.string(), docType: DocType.optional() })),
  due: z
    .object({
      from: z.enum(["arrivalDate", "permitExpiry", "diplomaDate"]),
      offsetMonths: z.number().int().optional(),
      offsetDays: z.number().int().optional(),
      hard: z.boolean().optional(),
      windowEndMonths: z.number().int().optional(),
    })
    .optional(),
  appliesIf: Condition.optional(),
  hiddenIf: Condition.optional(),
  dependsOn: z.array(z.string()).optional(),
  facts: z.array(z.string()),
  packId: z.string().optional(),
  slotFilter: z.array(z.string()).optional(),
  words: z.array(z.string()),
  minutes: z.number().int().optional(),
  infoOnly: z.boolean().optional(),
  onlyOnRequest: z.boolean().optional(),
  linkJourney: JourneyId.optional(),
  localOnly: z.boolean().optional(),
});
export type Step = z.infer<typeof Step>;

export const Journey = z.object({
  id: JourneyId,
  title: Copy,
  depth: z.enum(["D3", "D2", "D1", "stub"]),
  banner: z.string().optional(),
  steps: z.array(Step),
});
export type Journey = z.infer<typeof Journey>;

export const Urgency = z.enum(["none", "soon", "overdue", "hard_soon"]);
export type Urgency = z.infer<typeof Urgency>;

export type ShownFact = Fact & { showFigure: boolean };

export type PlanStep = Step & {
  status: StepStatus;
  dueDate?: ISODate;
  windowEnd?: ISODate;
  urgency: Urgency;
  needsFirst: string[];
  factsToShow: ShownFact[];
  origin?: "journey" | "letter" | "user" | "recovery";
  /** For recovery steps: the step they unblock and the issue that created them. */
  recoveryFor?: { stepId: string; issueId: string };
  /** For a step paused by a reported problem. */
  pausedBy?: string;
};

/* ---------- Words ---------- */

export const GlossaryTerm = z.object({
  id: z.string(),
  fr: z.string(),
  aliases: z.array(z.string()).default([]),
  plain: Copy,
  note: z.string().optional(),
  redFlag: z.boolean().optional(),
  status: z.enum(["draft", "sourced"]),
  /** A line as it might appear on a French letter or form, and what it means. No figures. */
  example: z.object({ fr: z.string().min(1), en: z.string().min(1) }),
  /** Journey and playbook step ids where the term appears (generated: npm run glossary:steps). */
  steps: z.array(z.string()).default([]),
  /** Extra written forms to link in step copy (plurals, short forms). The French form is always linked. */
  forms: z.array(z.string()).default([]),
  /** false: never link this term inside step copy (too common a word). */
  link: z.boolean().default(true),
  /**
   * Broader terms whose country comparison also tells you something about this one
   * (CPAM is the local office of Ameli). Used only when a pack has no line for the term
   * itself, and always shown as "through <related term>", never as this term's equivalent.
   */
  related: z.array(z.string()).default([]),
});
export type GlossaryTerm = z.infer<typeof GlossaryTerm>;
export const GlossaryFile = z.array(GlossaryTerm);

export const EquivalentStatus = z.enum(["sourced", "draft", "none"]);
export type EquivalentStatus = z.infer<typeof EquivalentStatus>;

export const Equivalent = z.object({
  termId: z.string(),
  country: z.string().length(2),
  local: z.string(),
  status: EquivalentStatus,
  same: z.array(z.string()).default([]),
  differences: z.array(z.string()),
  reviewedBy: z.string().optional(),
  sourceUrl: z.string().url().optional(),
});
export type Equivalent = z.infer<typeof Equivalent>;

export const AdminLevel = z.object({
  fr: z.string(),
  role: z.string(),
  local: z.string(),
  status: EquivalentStatus,
});
export type AdminLevel = z.infer<typeof AdminLevel>;

export const CountryPack = z.object({
  country: z.string().length(2),
  countryName: z.string(),
  entries: z.array(Equivalent),
  levels: z.array(AdminLevel),
  openPoints: z.array(z.string()).default([]),
});
export type CountryPack = z.infer<typeof CountryPack>;

/* ---------- Packs, rules, extractions, verdicts ---------- */

export const CheckType = z.enum([
  "presence",
  "notExpired",
  "yearMatches",
  "fuzzyEquals",
  "currencyIs",
  "languageIs",
  "signed",
  "manualReview",
]);
export type CheckType = z.infer<typeof CheckType>;

export const DocumentSlot = z.object({
  id: z.string(),
  docType: DocType,
  label: z.string(),
  icon: PictogramName,
  requiredIf: Condition.optional(),
  hint: z.string().optional(),
});
export type DocumentSlot = z.infer<typeof DocumentSlot>;

/** Who a rule is written for. "all" means anyone on that procedure. */
export const UserCategory = z.enum(["student", "employee", "family", "entrepreneur", "refugee", "all"]);
export type UserCategory = z.infer<typeof UserCategory>;

/** "FR" for a national rule, "FR-59" for one department's préfecture list. */
export const Jurisdiction = z.string().regex(/^FR(-[0-9AB]{2,3})?$/);

export const Rule = z.object({
  id: z.string(),
  label: z.string(),
  slot: z.string(),
  check: CheckType,
  field: z.string().optional(),
  compareSlot: z.string().optional(),
  compareField: z.string().optional(),
  params: z
    .object({
      validMonths: z.number().int().optional(),
      currency: z.string().optional(),
      language: z.string().optional(),
    })
    .optional(),
  severity: z.enum(["warn", "error"]),
  messageKey: z.string(),
  sourceUrl: z.string().url(),
  checkedOn: ISODate,
  quote: z.string().optional(),
  toReverify: z.boolean().optional(),
  /** Raised each time the rule's logic or source changes, so a report says which rule it used. */
  version: z.number().int().min(1).default(1),
  jurisdiction: Jurisdiction.default("FR"),
  appliesTo: z.array(UserCategory).min(1).default(["all"]),
  sourceLabel: z.string().optional(),
});
export type Rule = z.infer<typeof Rule>;

export const Pack = z.object({
  id: z.string(),
  title: z.string(),
  stepId: z.string(),
  slots: z.array(DocumentSlot),
  rules: z.array(Rule),
  notChecked: z.array(z.string()),
  version: z.number().int().min(1).default(1),
  jurisdiction: Jurisdiction.default("FR"),
  /** Who decides on this file (the list belongs to them, not to Cachet). */
  authority: z.string().optional(),
  appliesTo: z.array(UserCategory).min(1).default(["all"]),
});
export type Pack = z.infer<typeof Pack>;

export const ExtractedField = z.object({
  value: z.string().nullable(),
  confidence: z.number().min(0).max(1),
});
export type ExtractedField = z.infer<typeof ExtractedField>;

/** How a document was read, in the browser. Kept with the extraction so the result page can show it. */
export const ReadingSummary = z.object({
  method: z.enum(["pdf-text", "ocr", "mixed"]),
  engine: z.string().max(80),
  pages: z.number().int().min(0).max(50),
  pageCount: z.number().int().min(0).max(5000),
  /** 0..1, how well the text was read (OCR confidence; 1 for a PDF's own text). */
  ocrConfidence: z.number().min(0).max(1),
  unreadablePages: z.array(z.number().int()).max(50).default([]),
  skippedPages: z.number().int().min(0).default(0),
});
export type ReadingSummary = z.infer<typeof ReadingSummary>;

export const Extraction = z.object({
  docType: DocType,
  fields: z.record(z.string(), ExtractedField),
  unreadableFields: z.array(z.string()).default([]),
  fileName: z.string().optional(),
  hash: z.string().optional(),
  corrected: z.array(z.string()).default([]),
  /** How the text was read. Absent for extractions made before the reading pipeline. */
  reading: ReadingSummary.optional(),
  /** The text that was read, on this device only, shortened. */
  textPreview: z.string().max(6000).optional(),
  /** What the AI thinks this document is, and how sure it is. The code compares it with the expected type. */
  detectedType: DocType.optional(),
  typeConfidence: z.number().min(0).max(1).optional(),
  /** Fields whose value was not found in the text that was read. */
  ungrounded: z.array(z.string()).default([]),
  /** The text was read but no AI is configured to pick out the fields. */
  aiUnavailable: z.boolean().optional(),
});
export type Extraction = z.infer<typeof Extraction>;

export const Verdict = z.enum(["GREEN", "AMBER", "RED", "GREY"]);
export type Verdict = z.infer<typeof Verdict>;

export const Evidence = z.object({
  label: z.string(),
  value: z.string().nullable(),
  compareLabel: z.string().optional(),
  compareTo: z.string().nullable().optional(),
  score: z.number().optional(),
});
export type Evidence = z.infer<typeof Evidence>;

export const RuleResult = z.object({
  ruleId: z.string(),
  label: z.string(),
  slot: z.string(),
  verdict: Verdict,
  message: z.string(),
  howToFix: z.string().optional(),
  evidence: z.array(Evidence).default([]),
  sourceUrl: z.string(),
  checkedOn: ISODate,
  quote: z.string().optional(),
  toReverify: z.boolean().optional(),
  /** Which rule version decided this line (optional: reports saved before versions existed). */
  ruleVersion: z.number().int().optional(),
  jurisdiction: z.string().optional(),
  appliesTo: z.array(UserCategory).optional(),
  sourceLabel: z.string().optional(),
});
export type RuleResult = z.infer<typeof RuleResult>;

export const Report = z.object({
  packId: z.string(),
  createdOn: ISODate,
  results: z.array(RuleResult),
  counts: z.object({ GREEN: z.number(), AMBER: z.number(), RED: z.number(), GREY: z.number() }),
  noBlockingIssues: z.boolean(),
  reviewCount: z.number(),
  notChecked: z.array(z.string()),
  packVersion: z.number().int().optional(),
  jurisdiction: z.string().optional(),
  authority: z.string().optional(),
});
export type Report = z.infer<typeof Report>;

export const RuleMessage = z.object({ pass: z.string(), fail: z.string(), fix: z.string() });
export const RuleMessages = z.record(z.string(), RuleMessage);
export type RuleMessages = z.infer<typeof RuleMessages>;

/* ---------- Letters ---------- */

export const LetterAnalysis = z.object({
  sender: z.string(),
  letterType: z.string(),
  summary: z.string(),
  actions: z.array(z.string()),
  requestedDocuments: z.array(z.object({ label: z.string(), docType: DocType })),
  dates: z.array(z.object({ label: z.string(), date: ISODate, sourceSentence: z.string() })),
  containsLegalDecision: z.boolean(),
  extractedText: z.string(),
});
export type LetterAnalysis = z.infer<typeof LetterAnalysis>;

export const LetterResult = z.object({
  analysis: LetterAnalysis,
  redFlags: z.array(z.string()),
  stop: z.boolean(),
  draftReply: z.object({ fr: z.string(), translation: z.string() }).optional(),
  earliestDeadline: ISODate.optional(),
});
export type LetterResult = z.infer<typeof LetterResult>;

/* ---------- API ---------- */

export const ApiErrorCode = z.enum([
  "BAD_REQUEST",
  "TOO_LARGE",
  "RATE_LIMITED",
  "FORBIDDEN_ORIGIN",
  "CONSENT_REQUIRED",
  "AI_ERROR",
  "NOT_CONFIGURED",
  "NOT_FOUND",
  "RED_FLAG",
  "AI_INVALID",
]);
export const ApiError = z.object({ error: z.object({ code: ApiErrorCode, message: z.string() }) });
export type ApiError = z.infer<typeof ApiError>;

/** The browser sends the text it read, never the file. */
export const ExtractRequest = z.object({
  docType: DocType,
  hash: z.string().regex(/^[a-f0-9]{64}$/),
  fileName: z.string().max(200),
  text: z.string().min(1).max(24_000),
  reading: ReadingSummary,
  consented: z.boolean().default(false),
});
export type ExtractRequest = z.infer<typeof ExtractRequest>;

export const ExplainResult = z.object({ term: z.string(), plain: z.string(), label: z.literal("AI explanation, not checked") });
export type ExplainResult = z.infer<typeof ExplainResult>;


/* ---------- Country document rules ---------- */

export const FrenchVersion = z.enum(["usual", "on_request", "no", "depends"]);
export const CountryDocRule = z.object({
  civilDocLanguages: z.array(z.string()).min(1),
  frenchVersion: FrenchVersion,
  note: z.string().optional(),
  /** Overrides the file-level confidence once a person has checked this country. */
  confidence: Confidence.optional(),
});
export const CountryDocsFile = z.object({
  about: z.string(),
  sourceUrl: z.string().url(),
  checkedOn: ISODate,
  checkedBy: z.string(),
  confidence: Confidence,
  countries: z.record(z.string(), CountryDocRule),
});
export type CountryDocsFile = z.infer<typeof CountryDocsFile>;

/* ---------- Reported problems and recovery playbooks ---------- */

export const IssueKind = z.enum(["doc_rejected", "no_reply", "asked_more_docs", "appointment_missed", "other"]);
export type IssueKind = z.infer<typeof IssueKind>;
export const IssueDoc = z.enum(["birth_certificate", "passport", "residence_document", "address_proof", "bank_details", "photo", "enrolment", "other"]);
export type IssueDoc = z.infer<typeof IssueDoc>;
export const IssueReason = z.enum(["not_translated", "missing_parents", "too_old", "unreadable", "not_original", "wrong_name", "unknown"]);
export type IssueReason = z.infer<typeof IssueReason>;

export const Issue = z.object({
  id: z.string(),
  stepId: z.string(),
  kind: IssueKind,
  doc: IssueDoc.optional(),
  reason: IssueReason,
  /** The person's own words. Stays on the device. */
  note: z.string().max(2000).optional(),
  createdOn: ISODate,
  source: z.enum(["local", "ai"]),
});
export type Issue = z.infer<typeof Issue>;

export const PlaybookStep = z.object({
  key: z.string(),
  icon: PictogramName,
  when: Condition.optional(),
  /** "stalled": reuse the paused step's own place (website, office). */
  where: z.union([z.literal("stalled"), z.object({ label: z.string(), url: z.string().url().optional(), kind: z.enum(["online", "in_person", "post", "phone"]) })]),
  title: Copy,
  why: Copy,
  how: z.object({ guided: z.array(z.string()).min(1).max(3), standard: z.array(z.string()).min(1) }),
  words: z.array(z.string()).default([]),
  facts: z.array(z.string()).default([]),
});
export const Playbook = z.object({ id: z.string(), kind: IssueKind, steps: z.array(PlaybookStep).min(1) });
export type Playbook = z.infer<typeof Playbook>;
export const PlaybooksFile = z.object({ playbooks: z.array(Playbook) });

/** What the AI (or the local reader) understood from the person's words. Code decides what happens next. */
export const SituationReading = z.object({
  stepId: z.string().nullable(),
  kind: IssueKind,
  doc: IssueDoc.nullable(),
  reason: IssueReason,
  legalDecision: z.boolean(),
  confidence: z.number().min(0).max(1),
});
export type SituationReading = z.infer<typeof SituationReading>;
