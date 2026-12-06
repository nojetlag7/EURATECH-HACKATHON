# Alouette: production readiness plan

This pull request rebuilds Cachet as **Alouette**. It makes the product work with real documents, real AI and real sources, and drops the test-mode experience. This file holds the diagnosis and the plan. Design work starts once the questions at the end are answered.

## 1. Diagnosis: what is running today

| Area | What the code does | What production has |
| --- | --- | --- |
| "Test mode" label | `check.testmode` is shown on the Pre-Flight Check. The server guard (`src/lib/guard.ts`, `checkTier`) refuses every real upload with "Test mode: use sample documents only." unless `AI_TIER=paid`. | `AI_TIER=free`, `DEMO_MODE=true` |
| Document reading ("OCR") | No OCR engine. A real file goes to Gemini in one call (`src/lib/ai/extract.ts`), which reads and extracts at once. Sample files never reach any AI: their results come from a bundled cache keyed by file hash (`content/cache/demo.json`). In demo mode, the cache also matches by **file name**. | No `GEMINI_API_KEY` and no `AI_MODEL`, so even a paid tier would fail with NOT_CONFIGURED. |
| PDFs | Sent as-is to Gemini. No text-layer extraction, no page splitting, no scanned-PDF path. | n/a |
| Ask Cachet AI | Retrieval from a fixed registry: 38 topics, 106 words, journey steps and facts. Gemini only rewords what was found. A question outside the registry ("What is Revolut?") finds nothing, so there is no useful answer. | No Gemini key, so the rewording is off too. |
| Database | Neon is used for rate counters and backup pointers. | No `DATABASE_URL`: counters fall back to memory, and backups are off. |
| Storage | S3-compatible storage holds encrypted backups. | No `AWS_*` variables: backups are off. |

**Cause, in short:** production is deliberately set to the free demo tier, and the AI provider was never configured on Vercel. So the only working path is the cache of fictional samples. The test-mode label is accurate: the label is not the bug, the missing pipeline and credentials are.

Production variables found on Vercel (names and plain values only; no secrets were read): `DEMO_MODE`, `AI_TIER`, `DAILY_REQUEST_CAP`, `ALLOWED_ORIGIN`.

## 2. Plan

### A. Document reading that works (PDF, JPG, JPEG, PNG)
1. Check the type and size in the browser and again on the server: 8 MB, and the file's actual first bytes must match one of the four allowed types.
2. **Text-layer PDFs:** read the embedded text with pdf.js in the browser, page by page.
3. **Scanned PDFs and photos:** draw each page to an image and run Tesseract (French and English) in the browser. The engine files and language data are served from our own site: no third-party script.
4. **Replaceable engine:** an `OcrEngine` interface (`pdf-text`, `tesseract`, and later a cloud engine) so the engine can change without rewriting the page.
5. **AI extraction from the text, with consent:** the extracted text, never the image, goes to `/api/extract`, and the model returns structured fields. If no AI is configured, the page says so and still shows the text that was read.
6. **The code decides:** the existing rule engine (`src/lib/engine/checks.ts`) gives the result: Looks fine / Please review / Needs fixing / Could not read.
7. **Results page:** document type, extracted fields, names and dates, expiry dates, what is missing, what disagrees, unreadable parts, the rules applied with their official source, and next steps. It shows three separate measures: reading confidence (OCR), extraction confidence (AI), and the rule result.
8. **When reading fails:** the page says what went wrong, offers another upload, and gives tips for a clearer photo. Nothing is made up.

### B. No more test mode
- Remove the `AI_TIER` gate. Every environment uses the real pipeline. Sample files stay available as a clearly labelled "Try with a sample", never called test mode.
- Remove the match on file name: a sample is recognised only by its exact bytes.
- Separate the environments with `VERCEL_ENV`. Development may label test data; production never shows a test interface.
- Add a status page for administrators (`/status`, protected by `ADMIN_TOKEN`). It lists each service: configured or not, and reachable or not. Users see "This part is not set up yet" rather than a silent failure.
- Add `docs/production-checklist.md`, listing every variable, its provider, where it is set, and how to test it.

### C. Ask Alouette AI: general and sourced
- **Layer A, general AI:** a provider interface with Gemini by default. General questions get a real answer (Revolut, tech, language, emails), labelled "General explanation". There is no forced immigration angle.
- **Layer B, current information:** Gemini grounding with Google Search. Official French sites (service-public.fr, ameli.fr, caf.fr, prefectures) come first. Links shown are only those the search actually returned. Each answer is labelled "From official sources", "General explanation", "For your plan" or "Check with the office".
- **Classification:** each question is sorted into one of seven types: general, current fact, French administration, my plan, a document, nearby services, or a request to change something. Each type uses the right tools.
- **What stays from today's safety work:** the model never invents an amount, a fee or a deadline (the code refuses such answers), letters about refusals stop and go to a person, and plan changes still need a click.

### D. The look: Alouette
- The header takes its structure from French public-service sites (white header, deep blue, clear cards, breadcrumbs, a calm and readable layout), without copying them.
- **The Marianne "République Française" block, the Marianne font and the State design system (DSFR) are not used.** They are reserved for State services, and using them would present a private app as a government service. In their place: an original **lark (alouette) mark** with a thin tricolour line and the name **Alouette**.
- A floating "Ask Alouette" button opens a chat panel on every page of the app, on desktop and on mobile.

### E. Safe regular expressions
- New code uses no regular expression that can backtrack badly (ReDoS).
- Add `eslint-plugin-regexp` with `no-super-linear-backtracking`, `no-super-linear-move` and `no-misleading-capturing-group`, run by `npm test`, and fix every existing finding.

### F. Testing
Real files for every case in the brief: a text-layer PDF, a scanned PDF, a clear photo, a blurry photo, a multi-page file, an unsupported file. The AI acceptance questions from the brief run against the deployed site. A report comes at the end.

## 3. Credentials needed from the owner
| Variable | Provider | Where | Blocks |
| --- | --- | --- | --- |
| `GEMINI_API_KEY`, `AI_MODEL` | Google AI Studio | Vercel → Project → Settings → Environment Variables | AI extraction, general answers, sourced search |
| `ADMIN_TOKEN` | any long random string | Vercel | the status page |
| `DATABASE_URL` (optional) | Neon | Vercel | shared rate limits, backups |

## 4. Decisions (answered by the owner)
1. **Rename everything** from Cachet to Alouette: header, page titles, texts, Ask Alouette AI. The repository and the Vercel address stay as they are.
2. **An original lark mark** with a thin blue-white-red line and the name Alouette. No Marianne block, no DSFR.
3. **The checker is Régis** (Better Call Régis, the Vibe Coding Arena quality dashboard), which scans the repository for vulnerabilities. Every finding it reports is fixed on this branch. The regex lint stays as a safeguard.
4. **General answers are allowed**, labelled "General explanation", with live search links for current facts. They give no fee, amount or date unless a returned source contains it.

## 5. Handover (2026-12-06, end of session 1)

Done and deployed (branch `alouette-production`, PR #4, Vercel project `cachet-demo`, live at alouette-fr.vercel.app):
- Real reading: PDF text layer, scanned PDFs, JPG, PNG, multi-page, French and English, in the browser. Grounding checks; three separate confidence measures. Test mode removed.
- `/status` admin page (HEALTH_TOKEN) and `docs/production-checklist.md`.
- Ask Alouette: questions sorted into 7 kinds (`src/lib/assistant/classify.ts`); general and current ones go to `/api/assistant/general` (Gemini with Google Search; only returned links; unsourced figures removed; label "From official sources" or "General explanation"). If search is refused, it answers without it, labelled "General explanation", with every figure removed.

Found while testing with the project key (free tier): `gemini-3.5-flash-lite` works; Google Search grounding returns HTTP 429 on this key, and back-to-back calls can be rate limited. A paid key, or a key with search grounding enabled, gives sourced answers.

Still to do, in order:
1. Vercel: add `GEMINI_API_KEY` (Production) and `HEALTH_TOKEN`; `AI_MODEL=gemini-3.5-flash-lite` is already set. Remove `DEMO_MODE` and `AI_TIER`. Redeploy, then open `/status` and run the AI check.
2. Rename Cachet to Alouette everywhere (UI, i18n, metadata, README), original lark mark with a thin tricolour line; DSFR-inspired but original look (white header, deep blue, cards, breadcrumbs). No Marianne, no DSFR assets.
3. Floating "Ask Alouette" button and chat panel (welcome, suggestions, typing indicator, history, new conversation, error and retry), desktop and mobile.
4. Régis (vca.bettercallregis.com) findings, once team access is approved.
5. End-to-end tests on the live site (OCR cases, AI acceptance questions) and the final 10-point report.
