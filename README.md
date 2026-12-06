# Cachet

Your French paperwork, in your words. Cachet turns a newcomer's situation into a dated plan, explains French admin words through the closest equivalent at home, checks a document set against a fixed list before you send it, and reads French letters in plain words.

**The model reads, the code decides.** The AI only extracts text and fields. Fixed rules in `src/lib/engine` decide every verdict (Looks fine, Please review, Needs fixing, Could not read). The AI never adds a requirement, a fee, a deadline or an equivalent.

Not legal advice.

## Run it

```bash
npm install
cp .env.example .env.local   # reading works with no key; AI field extraction needs GEMINI_API_KEY
npm run dev                  # http://localhost:3000
```

| Command | What it does |
| --- | --- |
| `npm run dev` | Dev server |
| `npm run build` | Production build |
| `npm run typecheck` | `tsc --noEmit` |
| `npm test` | Vitest: engine, planner, words, red flags, copy lint, content schema, demo fixture |
| `npm run facts:check` | Validates `content/facts.json` and lists stale facts |
| `npm run lint` | ESLint |
| `npm run db:migrate` | Apply Prisma migrations to Neon (`prisma migrate deploy`) |
| `npm run db:studio` | Browse the database with Prisma Studio |

Rehearse a date with `?today=YYYY-MM-DD` on any app page.

## Demo path (about 3 minutes)

1. `/` then **Start**: six questions (language, journey, country, arrival, permit, city), then the stamp reveal.
2. **Today**: next step, deadlines, what to bring, phase stamps.
3. Switch **Guided / Standard / Expert** in the header: one content set, three presenters.
4. **Words**: search `Ameli` to see the closest Ghana equivalent, what is the same and what is different.
5. **Pre-Flight Check** then **Load sample files (first try)** then **Check against the list**: RED, AMBER and GREY items with how to fix. Then **Load corrected sample files**: no blocking issues, one item to review.
6. **Letter Scanner**: the prefecture sample stops and hands off to a person. The OFII sample gives a plain summary, dates and a draft.
7. **Me**: export, import, erase, load the sample profile.
8. **Ask Cachet AI**: tap **Health** to see the health-cover topic, where you are on your own Ameli step, and cards to open the step, find the nearest CPAM and open Ameli. Ask "What should I do next?" for your next open steps with their dates. Ask "I am looking for accommodation in Lille": the housing topic, the ADIL, and a card offering to add "Look for a home" to the plan; press it, then open the task from Path and remove it. Ask "I have opened my bank account" for a card that offers to mark the step as completed. Ask "I have a fever, what should I take?" to see the medical stop.

## What is real and what is mocked

| Part | Status |
| --- | --- |
| Planner, due dates, urgency, phases | Real, deterministic (`src/lib/journey`) |
| Rule engine and verdicts | Real, deterministic (`src/lib/engine`) |
| Words lookup and country packs (Ghana, Senegal, Côte d'Ivoire, Cameroon) | Real content, marked draft until a person from each country reviews it |
| Red-flag scan on letters | Real, keyword rules (`src/lib/safety/redflags.ts`) |
| Rerouting after a problem | Real, deterministic (`src/lib/replan.ts`, `content/playbooks.json`). The problem is read by Gemini on the paid tier with consent, otherwise by keyword rules on the device (`src/lib/situation.ts`) |
| Country rules for civil documents | Research draft, marked to check (`content/countries/documents.json`) |
| Recommendations | Real, deterministic (`src/lib/insights.ts`) |
| Document and letter reading | Real, in the browser: PDF text layer (pdf.js) or OCR (Tesseract, French and English) page by page, up to 10 pages. The file never leaves the device; only the text read goes to Gemini, after consent, to pick out fields. The code then checks every value against that text and the rules decide. The fictional samples go through the same steps |
| Real uploads | PDF, JPG, JPEG, PNG up to 8 MB, after the consent sheet. Without `GEMINI_API_KEY` the text is still read and shown, and every field says Could not read |
| Facts (amounts, deadlines) | `content/facts.json`, each with source, date and confidence. Facts marked `toVerify` show no figure |
| Worker, family and founder journeys | Short first outlines (D1) from service-public.gouv.fr pages, labelled as not reviewed |
| Map of offices | Real: public directory (DILA) and IGN geocoding and tiles, fetched by this site's server |
| Services list | Real public services and one association, no partners (`content/services.json`) |
| Ask Cachet AI (38 everyday topics, personal context, action cards, plan proposals) | Real, deterministic retrieval (`src/lib/assistant`). Gemini only rewords the snippets when the person allows it and the server has a key; every answer is checked by code before it is shown. Without a key, the same answer comes from the list, unchanged |
| Organisation enquiries and dashboard | Real, switched on by `ENQUIRY_PUBLIC_KEY` and `PARTNER_DASHBOARD_TOKEN`; tested end to end on 2026-12-06 with a throwaway key |

## Ask Cachet AI

The model reads, the code decides. Cachet's code reads the question's intent (`src/lib/assistant/intents.ts`), runs the tools below itself, and builds the answer from the sourced registry. The model, when allowed, only rewords the snippets it is given and cites them; it never calls a tool and never sees the database.

| Tool | Access | Runs on | What it does |
| --- | --- | --- | --- |
| readProfile | read | device | Country, town, situation, arrival and permit, only with "Use my profile and plan" on |
| readPlan, readTaskStatus | read | device, ids to server | The plan's steps, statuses and dates, sent as ids only |
| readCheckResults | read | device, ids to server | The last document check: list used, date, number of items to review |
| searchOfficial | read | both | Topics, glossary terms, steps and facts from the registry |
| compareCountry | read | both | The closest equivalent in the person's country, marked draft or sourced |
| searchServices | read | both | Public services and associations, with their relation to Cachet |
| openMap | read | server | Offices near the person, from the public directory |
| officialProcedure | read | both | The official page for a topic, step or fact |
| proposeTask | propose | device | A card offering to add a topic's task to the plan |
| proposeStatus | propose | device | A card offering to mark a matched step as completed or blocked |

A proposal changes nothing. The plan changes only when the person presses the button on the card, on their device; the card then says "Added" or "Changed", with a link. A task can be removed from its step page.

What is needed for AI rewording (the rest works without it):

- `GEMINI_API_KEY`: a Google AI Studio key, set on the server only (Vercel project settings or `.env.local`), never in client code.
- `AI_MODEL`: the Gemini model id; the AI steps need it with the key. `DEMO_MODE` and `AI_TIER` are no longer read.
- Without them, `/api/assistant` answers `503 NOT_CONFIGURED` and the page says "AI answers are off on this server" and keeps the answer from the list. A rate limit gives "busy", an invalid AI answer is dropped and the list answer stays.

## Backend (Neon)

Neon project `steep-fire-89073993`, branch `production`, declared in `neon.ts`.

| Service | Used for | Code |
| --- | --- | --- |
| Postgres, through Prisma 7 with `@prisma/adapter-pg` (node-postgres over the pooled URL) | Rate limit and daily cap counters shared by every server instance (`rate_counters`), backup pointers (`backups`), monthly visit counts per listing (`referral_counts`) and sealed organisation enquiries (`partner_enquiries`) | `prisma/schema.prisma`, `src/lib/server/db.ts`, `src/lib/server/counters.ts`, `src/lib/guard.ts` |
| Object Storage, bucket `uploads` (private), through the Files SDK | Backups that the browser encrypted (AES-GCM, key from a passphrase with PBKDF2) before upload | `src/lib/server/storage.ts`, `app/api/backup/*`, `src/lib/backup.ts`, `src/components/MoveDevice.tsx` |

`/api/health` runs a round trip on each service (a Postgres query; write, read and delete of a throwaway object). In production it needs the `x-health-token` header.

Set up a new machine:

```bash
npm i -g neon@latest
neon login
neon deploy            # provisions neon.ts services and pulls env vars into .env.local
npm run db:migrate     # applies prisma/migrations
```

Migrations use the direct (non-pooled) URL; `prisma.config.ts` derives it from `DATABASE_URL` by dropping `-pooler`, or reads `DIRECT_URL`. All credentials are read on the server only.

## Deploy on Vercel

The live demo is the Vercel project `cachet-demo`. It builds with the default Next.js settings (`npm run build` runs `prisma generate` first; no database is needed to build).

| Variable | Needed | Value for the public demo |
| --- | --- | --- |
| `GEMINI_API_KEY` | for AI | Server only. Without it documents are still read on the device, fields say Could not read, and the pages say AI is not set up |
| `AI_MODEL` | for AI | Gemini model id. The AI steps need both the key and the model |
| `DAILY_REQUEST_CAP` | no | `300` |
| `ALLOWED_ORIGIN` | no | Extra origins allowed to call the API, comma-separated. The site's own address is always allowed, so preview deployments work without it |
| `DATABASE_URL`, `COUNTER_SALT` | no | Shared rate counters in Neon. Without them, counters are kept in memory per instance |
| `AWS_*` | no | Neon Object Storage for Move to another device. Without them that section says it is not available |
| `HEALTH_TOKEN` | recommended | Opens `/status` (and `/api/health`), which names missing settings and runs live checks. See `docs/production-checklist.md` |
| `ENQUIRY_PUBLIC_KEY` | no | Public key that browsers seal organisation enquiries with. Make it with `npx tsx scripts/enquiry-keys.ts`, which writes the private key to a file you keep off the server. Without it (or without `DATABASE_URL`) the enquiry form says it cannot receive enquiries and names what is missing |
| `PARTNER_DASHBOARD_TOKEN` | no | Code for `/organisations/dashboard` (at least 24 characters). Without it the dashboard API answers 404 |

Steps: import the repository in Vercel (or run `vercel deploy --prod` from this folder), set the variables above, deploy. `.vercelignore` keeps local env files out of uploads.

What the deployment sends: a Content Security Policy that allows only this site's own scripts, styles, fonts, images and connections; no framing; no referrer to other sites; `no-store` on every API answer.

## Privacy

No accounts, no analytics, no third-party scripts, no cookies. Everything a person enters stays in `localStorage` on their device (key `cachet`), with export, import and erase on the Me page. The server database holds only: request counters (keyed by a salted hash of the IP, deleted after two days); pointers to backups the browser encrypted with a passphrase the server never sees (30 days); monthly visit counts per listing, only after the person agrees (none today, as no listing has a commercial link); and organisation enquiries sealed in the browser with the operator's public key (12 months). Fonts are self-hosted at build time. Gemini, IGN and the DILA directory are reached only through this site's server, only when the person asks (consent screens for Gemini; a Search press or a location permission for the map), and request bodies are not logged. `/legal/privacy` says the same in plain words and states that it is not a statement of legal conformity.

## Add content

**A journey.** Add `content/journeys/<id>.json` following the `Journey` schema in `src/lib/contracts.ts`. Every step needs `copy.guided` and `copy.standard`; `copy.expert` is optional. Put amounts and dates in `facts.json` and reference them with `{{fact:id}}`. Import it in `src/lib/content.ts` and add the id to `JourneyId`. `npm test` validates the schema and the guided-copy rules.

**A country.** Add `content/equivalents/<country>.json` following `CountryPack` and register it in `countryPacks` in `src/lib/content.ts`. Use status `none` with an empty local name where there is no equivalent; never invent one.

**A document check.** Add `content/packs/<id>.json` (slots and rules, `Pack` schema) and messages in `content/messages/en.json`. Add a fixture under `content/fixtures` and a test.

## Layout

```
app/                 routes (landing, /start, /app/*, /help, /legal/*, /api/*)
content/             facts, journeys, glossary, equivalents, packs, messages, cache, fixtures
src/lib/             contracts (Zod), engine, journey planner, words, safety, ai (server-only)
src/store/           Zustand store persisted to localStorage, hooks
src/components/      UI
public/samples/      fictional sample documents (SVG, watermarked SAMPLE)
tests/               Vitest
```

## Decisions

Choices made where the brief left room. The simpler option was taken each time.

- Product name is Alouette (was Cachet). User-facing strings, content and the brand config were renamed; code comments, test names, sample SVGs and the `cachet` localStorage key were left as they are, so existing devices keep their data. In French, Alouette takes "elle" and elides ("d'Alouette", "qu'Alouette").
- Look and feel follows French public-service sites (service-public.gouv.fr, DossierFacile) without copying them: a brand block top left (emblem, name in capitals, motto) next to the service name, a white header with the main menu underneath (active item underlined), flat square-cornered buttons, a footer with a blue top rule and links separated by thin bars. The emblem is an original lark on a bleu-blanc-rouge perch. Alouette is not a government service, so it never uses Marianne, the "République française" block or the Marianne typeface; headings use Public Sans (open licence) and body text stays Atkinson Hyperlegible Next.
- The motto under the name ("Pas à pas") is part of the logo and is not translated. The service name and its line next to the block are translated (`brand.title`, `brand.sub`).
- The desktop side rail was replaced by a top menu holding all nine sections. Below 1024 px the five-item bottom bar stays; the tools are reached from Today and the Path toolbox, as before.

- Production readiness pass (December 2026): the test mode is gone. `DEMO_MODE` and `AI_TIER` are no longer read, the hash cache is no longer used by the routes, and samples are read by the same OCR pipeline as a person's own file.
- OCR runs in the browser (Tesseract 7, LSTM, `fra+eng`, best_int data) with every engine and language file served from this site (`public/ocr`, copied by `scripts/copy-ocr-assets.mjs`). A cloud OCR would send the image to a third party; the in-browser engine keeps the file on the device. `OcrEngine` is an interface, so a server engine can replace it.
- A PDF page with 40 letters or more in its text layer is read from that layer (confidence 1); otherwise it is drawn at up to 2400 px and sent to OCR. A page under 50 % OCR confidence or with fewer than 12 letters counts as not read and is listed by number; it is never sent to the AI.
- The file type is decided by the first bytes, not the name. SVG is accepted only for the shipped fictional samples.
- Grounding: a value the AI returns must be found in the read text (dates in their usual printed forms, one OCR slip allowed in words of 5 letters or more). A value that is not found is shown with a note and its confidence is capped under the rule threshold, so the rules say Could not read. For letters, a date is kept only when 80 % of the words of its source sentence are in the text.
- OCR confidence, AI confidence and the rule result are shown as three separate measures.
- A presence rule says Could not read, not Needs fixing, when its field was not read or the AI step did not run. Needs fixing stays for a document that was read and does not have the value.
- `AI_MODEL=gemini-3.5-flash-lite`. On 2026-12-06 it answered in about 1 s (plain) and 5 s (structured) with the project key; `gemini-3.8-flash` returned HTTP 503 and `gemini-3.6-flash` did not answer in 20 s. Gemini 3 models get a LOW thinking level: picking fields and rewording need little reasoning, and the default level can exceed the timeout. Values the model returns with HTML entities are turned back into letters before the grounding check.
- The status page's AI check runs three steps: model lookup (is the key accepted, does the model exist), a plain answer, and a structured answer, so an administrator can tell a bad key, a wrong model id and a slow or overloaded model apart.
- The admin status page `/status` reuses `HEALTH_TOKEN` instead of adding an `ADMIN_TOKEN`: one secret, one page. The token goes in an `Authorization` header, never the address, and is compared in constant time. It lists setting names and what each one powers, never values. The page is in English only, like the organisations dashboard.
- The CSP allows `'wasm-unsafe-eval'` so the OCR engine can run WebAssembly; it does not allow `eval`.

- "Why this is on your path" lines come from fixed rules in `src/lib/personalise.ts`: each rule looks at the plan (a step citing a given fact, a step that depends on a profile field) and the profile, and writes one line that names its steps, its fact ids and the profile fields behind it. Figures appear only through facts that may show one. Lines tied to the most urgent open step come first. French level was not in the profile, so it is a new optional question on the Today profiling card; it only adds an explanation, never a step.
- The AI layer (`src/lib/ai/whyLines.ts`, `/api/personalise`) is used for the Today block only; step cards always show the rule lines. The model may only reword and reorder: the answer must parse with Zod, keep the same line ids once each, add no number that was not already in that line, cite no fact id the line did not cite, add no link or banned word, and stay close to the original length. The server and the browser both run this check; any failure shows the rule lines. In demo mode, or without a key, no request is made and the block shows "AI explanations are off in this demo." A saved letter with a red flag, or a reported problem whose note contains a red-flag term, stops the AI call before any request; the server also refuses lines that contain a red-flag term.
- CESEDA facts were read on Légifrance on 2026-12-05 (code version in force that day) and link to each article page. `rece.fee` is now the reduced first-issue tax of L. 436-1 I for cards under L. 422-10 to L. 422-12 (in force since 1 May 2026); the old figure and the "lower with a valid permit" line are gone. These facts are marked `official` because the article text itself was read, with `checkedBy` saying it was not reviewed by a lawyer. Anything an article leaves to a decree (the yearly student hour figure, the RECE salary threshold, the L. 433-4 conditions) stays `toVerify` or shows no figure.
- `npm run facts:check` and the tests now also require `checkedBy`, an https source and a known confidence on every fact; refuse a figure in the statement of a `toVerify` fact (statements are shown on step cards); and require every `{{fact:id}}` token in step and recovery-step copy to be listed in that step's `facts`.
- `cacheComponents` is off in `next.config.ts`. The app is client-state heavy and does not need it.
- The plan is derived from the profile and step statuses on every render, not stored.
- Content is written in English. The UI chrome is in English and French.
- Steps in the "before the flight" phase get no due date once the person has arrived.
- shadcn-style primitives (button variants) are hand-written with `cva`; the shadcn CLI was not used.
- Country flags are shown as two-letter code badges, not emoji, for consistent rendering.
- Pre-Flight Check and Letter Scanner live in the desktop rail and on Today; the mobile bottom bar keeps four items (Today, Path, Words, Me).
- Two generic steps were added: `s09b-transport` and `s10b-housing-aid` (the CAF claim), so non-Lille users get a version of those steps.
- Academic year rolls over on 1 September.
- Name matching: similarity of 0.92 or more is a match; 0.85 to 0.92 is "close" and gives Please review.
- A field below 0.6 confidence, or unreadable, gives Could not read. A value the person corrects counts as readable.
- Count banners avoid plurals ("Items to review: 1") so both languages stay correct without plural rules.
- Sample SVGs are marked `-text` in `.gitattributes` so line endings never change their hash.
- Neon was added on request. Rule 4 was narrowed from "no database" to "no personal data on the server in readable form": Postgres holds counters and backup pointers only, and backups are encrypted in the browser.
- Prisma is pinned to 7.10.1 (stable). The `latest` tag on npm points at an 8.0 release candidate.
- Prisma uses node-postgres (`@prisma/adapter-pg`) over Neon's pooled URL, which suits Vercel's Node runtime.
- Rate counters fail open to in-memory counters if the database is unreachable, so a database outage does not take the app down.
- The visual theme moved to bleu, blanc, rouge. Cachet is not a government service, so it never uses the Marianne block, the "République française" mark or official logos.
- No points, levels, streaks or confetti. Progress is shown plainly: "3 of 12 steps done" and "Next: <step>". A finished step is enough; rewards made the app feel like a game when the subject is a residence permit. The visit-day list that fed the streak is no longer stored; old saved data with it is dropped on import.
- The Path follows a lesson-map layout: phase sections with a centred title and a fold button, nodes alternating around the centre with a card on the outer side, dashed curves between them. On a phone the nodes zigzag on the left and the cards line up on the right. A step with unmet dependencies shows a lock but can still be opened.
- Step images are original SVG scenes (`StepArt`), not photos: photos would need licences and loading from a third party, which rule 4 forbids. A self-hosted image per step can replace them later.
- Country document rules (`content/countries/documents.json`) say whether a country's civil certificates usually exist in French. They come from a research pass and are marked `toVerify`; the UI says so. Only `usual` and `on_request` count as "in French"; `depends` counts as unknown, so no step is removed for it.
- The sworn-translation step (`s03t-translate`) is hidden only when the country rules say certificates usually come in French (`civilDocsInFrench` true: for example Senegal, Côte d'Ivoire, Algeria, Luxembourg, Monaco). Countries where it depends (Cameroon, Belgium, Switzerland, Canada...) and countries missing from the list keep the step, because missing a needed translation costs more than reading a step you can skip. This replaces the earlier choice, which also hid it for "depends" and unknown countries, and matches the recovery playbooks, which already treated "not known to be French" as needing a translation. When the step is hidden, the Path page says why in one line and points to "Something went wrong?" for a certificate that is not in French.
- Every country rule in `content/countries/documents.json` stays `toVerify`: the data is a first research pass with no reviewed source per country. A country can get its own `confidence` once a person checks it; until then the Path line adds "(rule still to be checked)". Belgium, Switzerland, Luxembourg, Monaco, Mauritius and Seychelles were added to the list.
- Reported problems ("Something went wrong?") become Issues stored on the device. The AI, or the on-device keyword reader, only fills fixed fields (step, what happened, document, reason). Recovery steps come from `content/playbooks.json`, chosen by fixed conditions. The person can change every field before the plan changes.
- The AI reads a problem description only on the paid tier, after the person accepted the upload consent. Otherwise, and in demo mode, the on-device reader runs. A red-flag word stops the flow and hands off to a person, whichever reader ran; the AI can add a stop, never remove one.
- Detour steps take the urgency of the step they unblock but get no date of their own. A ready detour step comes before other steps of the same urgency.
- MVP hardening pass: the brief for it named a goal and checks but its list of steps did not come through, so the pass chose its own: error and 404 screens, security headers, an accessibility scan, content integrity tests, deploy fixes.
- Error screens never show the error text, which could contain personal data. They say the plan is still saved and offer to try again.
- The Content Security Policy has no nonces, so static pages stay static; inline scripts are allowed and everything else is same-origin only (the "Without nonces" option in the Next.js guide).
- The API accepts a request whose origin is the site's own host, so Vercel preview deployments work without listing each address. Same-origin GETs, which carry no Origin header, are accepted on the browser's `Sec-Fetch-Site: same-origin`.
- `Referrer-Policy: same-origin`: official sites linked from Cachet receive no referrer.
- `/app/` and `/api/` are excluded from search engines; the app holds nothing to index.
- Product pass (December 2026): the brief arrived with parts of section 3 (country intelligence) and section 4 (the AI assistant) cut off. Section 3 was read as "no country is hard-coded in the interface; comparisons come from the registry for any country, and an unsupported one is said plainly". Section 4 was read from the list that did arrive (personalised answers, follow-up questions, sources, several languages, loading, error and retry states, delete and clear).
- Country intelligence lives in `src/lib/country/intel.ts` and reads only the packs and the country document rules. The landing "Words" card is now `CountryCompareCard`: it shows the best line of the chosen country's pack (a sourced one first, a draft one labelled as draft) and says so when a country has no pack. It starts on the person's own country when they have one, otherwise on the pack with the most sourced lines. No `"GH"` default remains in the interface; a missing nationality means "no pack".
- Glossary terms can name broader `related` terms. When a pack has no line for a term, the lookup tries the related term and says so ("CPAM is part of Ameli, so this is the closest equivalent of Ameli"); it is never shown as the term's own equivalent. Only CPAM and Carte Vitale point at Ameli for now.
- The assistant (`/app/ask`) answers from the list first: the browser finds the words, comparisons, steps and facts that match the question (`src/lib/assistant/retrieve.ts`) and shows them with their sources. AI is a second, optional layer: only when the server has a key, and only after the person agrees that the question and a short situation (journey, home country, arrival, permit; never a name or document) go to Gemini. The model may only reword the snippets and must cite them; the server refuses an answer with a number not in the cited snippets, a link, a banned word, an eligibility promise or an unknown citation, and then the list answer stays. Red-flag questions (OQTF, refusal, police...) never reach a model and get the hand-off to a person.
- Conversations are kept on the device (at most 30, 80 messages each), can be deleted one by one or all at once, and go with "Erase everything". An answer stores the ids of its snippets, not copies, so a corrected fact shows up in old answers too.
- The hand-off links are now national (La Cimade, France Services, justice.fr, Allo Service Public) instead of Lille-only.
- Country names in the landing picker are filled in after hydration, because Node and the browser name some countries differently ("Hong Kong SAR China" / "Hong Kong").
- Every checker rule now carries `version`, `jurisdiction` (`FR` national, `FR-59` for the Nord préfecture list), `appliesTo` (student, employee, family, entrepreneur, refugee, all), `sourceUrl`, `sourceLabel` and `checkedOn`; packs carry a version and the authority that decides. Reports keep the version of each rule they used. Raise `version` whenever a rule's logic or source changes.
- When a list is written for another category (for example the student renewal list opened from a worker journey), the check says so and points to the official page. It never drops a rule: the same documents give the same report whoever runs it.
- The report keeps three things apart: items to review, checks that passed, and what the AI read (values read, corrected by you, unclear). It says plainly that it is not a decision and who decides.
- Worker, family and founder journeys replace the "not covered yet" page. They are short (D1) and built only from service-public.gouv.fr pages read on 2026-12-06 (F15898, F2209, F11166, F35795, F17048); each carries a banner saying it is a first outline not yet reviewed by a person. A date is computed only where an official fact with a value backs it (employee visa: 3 months after arrival; card requests: before the document ends). No fee or income figure was added. F15898 says it is being updated after decree 2026-1001: re-check it.
- A founder journey (`founder`) and a non-student long-stay visa option (`vlsts_other`) were added. Goals were not added to onboarding: the journey choice already says what the person is here for.
- After the journey question, every onboarding question can be skipped. A skipped country is stored as `ZZ` (the standard code for an unknown region, shown as "Country not given"); a skipped city means Lille-only steps stay hidden; a skipped arrival means no date depends on it.
- The city is free text, kept on the device. It is not sent anywhere unless the person searches the map.
- Step statuses are Not started, In progress, Completed, Blocked and Needs review, set by the person on each step. "Documents checked" stays as a sixth state set only by the document check. A check with items to fix now sets "Needs review" instead of "In progress".
- When a profile answer that can change the plan is edited (on the Me page, which is now editable), the plan is recalculated on the device and the Today page lists steps added, steps that no longer apply and dates that moved, with the answer that caused it. Display settings (mode, text size, language) do not trigger it. Only the last change is kept.
- Recommendations ("Cachet noticed") are fixed rules over the plan and the profile. Each shows why it appears. They never show an amount or a date that is not already on a step.
- The map (`/app/map`) lists offices from the public directory of the French administration (DILA, `api-lannuaire.service-public.gouv.fr`) and places searched towns with IGN geocoding (`data.geopf.fr`). Nothing about an office is typed in by hand: name, address, phone, website, hours and the directory's own update date come from the record. Records are asked for with a fixed field list that never includes the named officials of an office.
- The browser only talks to Cachet: `/api/places`, `/api/places/geocode` and `/api/places/tile/...` fetch from DILA and IGN on the server, so the Content Security Policy stays `'self'` for images and connections. The tile route answers only requests from the site's own pages.
- The map is a static grid of Plan IGN tiles with numbered pins, not a map library, so no third-party script is loaded. Directions are a plain OpenStreetMap link opened in a new tab.
- A search runs only when the person presses Search. "Use my location" asks the browser for permission each time, rounds the position to about 100 m before it leaves the device, and turns it into a town; `Permissions-Policy` now allows geolocation for this site only. Neither the search nor the position is stored on the server or logged.
- Distances are in a straight line ("as the crow flies") and say so. Opening hours are shown with the date the directory entry was last updated, because offices change hours and the directory may lag.
- Which kinds of office are shown first depends on the journey's category (student, employee, family, entrepreneur, refugee); every kind can be switched on or off. Town halls are searched in the chosen town only; other offices across the department, nearest first, five per kind. When the directory lists none of a kind, the page says so instead of hiding it.
- Services (`/app/services`) come from `content/services.json`, checked by the `Listing` schema in `src/lib/services/listings.ts`. Each listing has a partnership status (none, prospect, in discussion, pilot, signed/active, inactive) and a commercial type (none, referral fee, paid listing, pilot fee). Code, not wording, enforces the promises on the page: a public service cannot be given a commercial link, money without a partnership fails the schema, prospects, discussions and past partners are never shown, and the order is fit for the person, then public, then associations, then companies, whatever anyone pays.
- Cachet has no partners, so the list holds only public services and La Cimade, all marked "Not a Cachet partner" and "Cachet receives nothing". The Partners section says there are none yet. No company, logo or prospect was added. Each description is Cachet's own; the link was opened on 2026-12-06 and "free" is shown only where the organisation's page says so (France Services).
- A visit is counted only for a listing with a commercial link, and only after the person picks "Count it and open" in a consent sheet; "Open without counting" opens the same page. The count is one number per listing per month in `referral_counts`: no person, no IP, no time of day. Nothing about the person is ever sent to the organisation.
- The Allo Service Public link (F33328) returned 404 on 2026-12-06; the hand-off block now points to the service-public.gouv.fr contact page, which presents it.
- `/organisations` explains to organisations how Cachet plans to earn money (pilots, labelled listings, monthly visit totals), what a partner can never buy, and how a partnership moves. No price, customer, testimonial or figure is given; the number of pilots and signed partners is computed from `content/services.json` (none today). The page and the dashboard are in English only, like the legal pages: they are for organisations, while the app for newcomers stays in English and French.
- Enquiries are sealed in the browser (AES-GCM, with the key wrapped by the operator's RSA-OAEP public key) and the server stores only the sealed copy for 12 months. This keeps rule 4: the server holds no personal data it can read. If the site cannot receive enquiries, the form says why, keeps the text and offers to copy it; nothing is dropped silently. There is no email sending: that would need a third-party mail service.
- The dashboard (`/organisations/dashboard`) is for the person who runs Cachet, opened with `PARTNER_DASHBOARD_TOKEN`, not a login for each partner: accounts are out of scope (rule 4). It shows the pipeline by status, counted visits per listing and month, and the sealed enquiries, which it opens in the browser with the private key pasted into the tab. Enquiries can be deleted from there. Partners get their monthly totals from the operator.
- `content/services.json` is part of the site's code that browsers download, so a prospect written there would be visible to anyone who looks. Keep confidential prospects out of the repository; the file is for what can be public.
- **Ask Cachet AI** replaces the Ask page and keeps its rule: retrieval decides what is said, the AI may only reword the snippets it cites. The brief arrived cut off at section 4B (healthcare), so the everyday categories were taken from its first section: admin, health, housing, banking, work, tax, transport, family and school, emergencies. Each has a starter question on the page.
- Everyday answers come from `content/topics.json`: 38 short orientations written by Cachet in English and French, each with the glossary terms and facts it leans on, the official page (opened on 2026-12-06) and, where useful, the kind of office for the map, the public services to open and a task the person can add. A topic's text may not contain a digit (the schema refuses it), so no amount, date or deadline can hide there. Figures come only from `facts.json`.
- The brief asks for "dynamic retrieval, not manually written answers". Rules 1 and 2 forbid the AI from adding a requirement, fee or deadline and require a source and a date for every fact, so "dynamic" here means retrieval at question time from a registry where each entry carries its official page and the date it was checked, and the AI only rewords. Nothing is searched live on the web. When nothing matches, the page says so and offers service-public.gouv.fr and France Services instead of guessing.
- The rest of the brief (sections 4B to 15) added health (GP and specialist), housing search, guarantor and Visale, landlord documents, checks before signing, the electricity bill, bank cards and fees, contracts, payslips, rights at work, interviews, alternance, internships, the university system, CROUS, transport, recycling, the tax notice and benefits. Sources are service-public.gouv.fr, ameli.fr, mesquestionsdargent.fr (Banque de France), code.travail.gouv.fr, francetravail.fr, etudiant.gouv.fr, Campus France, energie-info.fr, ANIL, Ilévia, the Métropole Européenne de Lille and mesdroitssociaux.gouv.fr. Three orientation topics (first steps, French administration, family first steps) have no single official page and say so.
- The ADIL listing is the Nord and Pas-de-Calais one: Cachet's local area is Lille. Another area would need its own ADIL.
- Write tools are proposals (see "Ask Cachet AI" above). A task is offered only when no step of the plan already answered the question and no step has the same title; a status change only when the person says they did a step, or are stuck on one, and that step matched. Nothing is proposed without a plan, or with "Use my profile and plan" off. An added task has no date, because no official source gives one.
- Medical questions (a symptom with "I", "my" or a worry, or "what should I take") stop before retrieval and the AI: the answer says Cachet cannot give medical advice and shows the emergency numbers (as facts) and the Annuaire santé. The server refuses them too (422). Words like "diagnostic" (the housing energy report) or "is it serious" without a symptom do not trigger it.
- Card numbers, IBANs, long ID numbers and anything after "password", "PIN", "mot de passe" or "code secret" are replaced by "[removed]" on the device before the question is stored or sent, and again on the server. The answer says so and asks the person not to share them.
- Conversations are deleted from the device after 90 days without use (checked when the page opens). The page says so under the question box.
- Suggested questions change with the profile: not arrived yet or nothing done in the plan gives first-steps questions, then three for the person's situation (student, employee, family, refugee, founder); once steps are done, the situation's questions and renewal, moving and letters. A test checks every suggestion finds an answer in English and French.
- Words like "French", "France", "explain" and "help" are ignored when matching, so "Explain my French payslip" finds the payslip and not every step with "French" in its title. When a topic matched and the person has a journey, steps of other journeys are not used.
- A glossary word that names an office (CPAM, CAF, préfecture) gives a map card only when the question is about the word itself; when a topic answered, its own office is used, so a worker asking about housing does not see a CROUS card.
- "How far am I?" needs words about the plan ("which steps are blocked", "my progress"); "my card was blocked" is not read as a question about the plan.
- Emergency numbers (15, 17, 18, 112, 114) are facts with a source (service-public.gouv.fr F33954, read on 2026-12-06). The page does not say calls are free, because no fact says so yet.
- The bank topic uses service-public.gouv.fr F2417 (droit au compte) and warns never to share card codes.
- Personal answers use the person's own plan, sent as step ids and statuses only. The text ("In your plan, X is not started") is rebuilt from the registry by the same pure function on the device and on the server, so the AI can only repeat what the plan already says. "What should I do next?", "How is my progress?" and "Are my documents ready?" get the next open steps, the count of completed steps and the last document check (as items to review, never a decision). Asking what to do about a topic does not pull in the whole plan.
- When the person has a journey, only that journey's steps are used if any match; a student step is not shown to a worker. Facts that merely share two words with the question are used only when no topic or step answered.
- Action cards under an answer are chosen by fixed rules, at most four: the emergency call first, then steps in the person's plan, a document check for a renewal (only a list written for the person's category), the nearest office on the map (`/app/map?cat=...`) and the official site. Visits to a public service are never counted.
- "What Cachet uses" lists the fields used, says "Not given" for a missing one, and links to the Me page to correct them. "Use my profile and plan" is on by default and can be turned off: answers are then general. A conversation never writes to the profile.
- Conversation memory is off by default. When on, only the titles of the last three conversations are used, to offer "Pick up where you left off" and, with an AI answer, to keep continuity. They stay on the device. Conversations can be deleted one by one or all at once.
- The AI receives the area as "Lille" or "elsewhere in France", never the town typed by the person. A country left as "not given" and an unknown arrival are sent as missing, not guessed. Answers that guess the person's status (for example "you are undocumented") are refused by code, like answers with a figure the snippets do not hold.
- The bottom bar on phones says "Ask AI" to fit; the full name is used everywhere else. Today has an "Ask Cachet AI" box that opens the page with the question already asked.

## Open items

- Facts marked `toVerify` need a person to check the source and fill the value.
- The Ghana pack and the glossary are drafts: they need review by a person from Ghana and a French admin specialist.
- The Senegal, Côte d'Ivoire and Cameroon packs (`content/equivalents/sn.json`, `ci.json`, `cm.json`) cover the six common admin terms (acte de naissance, casier judiciaire, certificat de scolarité, attestation d'hébergement, mairie, préfecture). Every line is `draft` with no figures, because no reviewer from those countries has checked them; the name of the office that issues residence permits is left as "to confirm". The schema's field is `status`, so "confidence draft" became `status: "draft"`. No standard local equivalent of the attestation d'hébergement is known, so it is `none` in all three. Casier judiciaire, certificat de scolarité and attestation d'hébergement were added to the glossary so the packs point at real terms.
- Words lookup always returns something to show: a local equivalent only when it names something (status sourced or draft, non-empty name); otherwise the glossary term with the reason ("no equivalent known", no line in the pack yet, or no pack for the country); otherwise "not in the glossary yet" with the AI option and the closest glossary terms. A `none` entry is no longer returned as an equivalent, so the UI never shows a "Closest in ..." heading over an empty value. The Today page link reads "Words" instead of "Closest in ..." for countries without a pack.
- The glossary has 106 terms. Each has a plain definition (guided and standard), an `example` (a line as it might appear on a French letter or form, and what it means, with no figures) and `steps`, the journey and playbook steps it appears in. `steps` is generated by `npm run glossary:steps` from each step's word chips and its copy, and a test fails when it is out of date. Playbook steps are written `playbookId/key`. Most step copy is in English, so many terms appear in no step yet; their list is empty rather than guessed.
- Terms are linked inside step copy (why and how, in all three modes) by matching the French form and any listed `forms`, accent-insensitive, whole words, longest first, once per step. All-capital short forms (CAF, APL, TER) match only in capitals. Nothing inside a web address is linked. Red-flag terms and words that are also common English (`caution`) are not linked (`link: false`). English aliases are for search only, never linked. The popover is portalled to the page body so cards never clip it.
- "Dépôt de garantie" contains a word the copy lint forbids, so the deposit is listed under `caution`.
- The `cpam` alias moved from Ameli to its own CPAM term.
- Country packs now cover 38 countries (one file each in `content/equivalents`). Each new pack names the local town hall, the State's office, the birth record and the criminal record, and health insurance and tax where a national body is known; CAF is `none` with a note. Every line is `draft`, with no figures, an admin-levels table and open points, until a reviewer from that country checks it. Japan has no pack on purpose: it keeps the "no pack" path tested.
- Real-upload flow (paid tier) is wired but not tested against live Gemini in this branch.
- `npm audit --omit=dev` (2026-12-06) reports one advisory (ReDoS in `effect`, GHSA-7589-6fvf-x4pw) through `@prisma/config`, which the Prisma CLI uses to read `prisma.config.ts` at build and migrate time; it does not handle request data. The only offered fix is a downgrade to Prisma 6, so it was not applied. Update Prisma when a release ships a fixed `effect`.
- The privacy page still shows `<CONTACT EMAIL>`: a real contact address is needed before launch.
- The map tile limit (240 a minute per IP) is kept in memory per server instance.
- French content translation of journey steps.
- Country document rules need review by a person who knows each country's civil registry.
- Playbook steps are drafts: an advisor should review them.
- The fact `tenant.insurance` cites service-public.gouv.fr F2034, which on 2026-12-06 showed a page about the "garantie décennale" (builders' insurance), not tenant insurance. Find the right page and re-check the fact.
- Everyday topics in `content/topics.json` are written by Cachet in English and French and need review by a French admin specialist.
- A lost, stolen or blocked bank card has no topic yet: no official page was checked for it. Today the word "card" matches the residence card step instead; a topic with an official source would fix it.
- Glossary definitions and journey titles exist in English only, so a French-speaking person sees English definitions under "Mot" and an English situation name.
- Bank, energy and phone providers are not listed: the brief allows commercial links if disclosed, but none is signed, and providers are never ranked because they pay.
- The landing page logs a hydration warning in development: the country list names Hong Kong differently on the server and in the browser (`Intl.DisplayNames`).
- Ask Cachet AI was tested without an AI key on this machine (answers from the list we use). The AI rewording with personal context has not been run against live Gemini.
