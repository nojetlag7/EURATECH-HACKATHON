# Production checklist

Run through this before each production deploy. Every line can be checked by a person in a few minutes.

## 1. Settings (Vercel → Settings → Environment Variables → Production)

| Setting | Needed | Check |
| --- | --- | --- |
| `GEMINI_API_KEY` | yes | Present. Server only: never prefixed `NEXT_PUBLIC_`. |
| `AI_MODEL` | yes | `gemini-3.5-flash-lite` (tested 2026-12-06: answers in about 1 s plain, 5 s structured). On the test key, `gemini-3.8-flash` gave HTTP 503 and `gemini-3.6-flash` timed out. |
| `HEALTH_TOKEN` | yes, for the status page | 24 characters or more, random. |
| `DAILY_REQUEST_CAP` | recommended | A number, for example 300. |
| `DATABASE_URL`, `COUNTER_SALT` | optional | Shared rate counters. Salt is 16 characters or more. |
| `AWS_*` | optional | Encrypted backups (Move to another device). |
| `ENQUIRY_PUBLIC_KEY`, `PARTNER_DASHBOARD_TOKEN` | optional | Organisation enquiries and dashboard. |
| `DEMO_MODE`, `AI_TIER` | remove | No longer read. The status page flags them. |

Preview and development use their own values. Do not copy the production key into Preview unless you want previews to spend it.

## 2. After deploying

1. Open `/status`, enter `HEALTH_TOKEN`. The banner must say "Every required setting is present". If it says "Configuration error", fix the named settings and redeploy.
2. Press "Run again with a test AI call". The `ai` row must be green and show the model id.
3. Pre-Flight Check → "Load sample files (first try)". Each document shows "Read from the image (OCR)", a reading confidence and fields. No "AI is not set up" note.
4. Upload a fictional PDF with a text layer, a scanned PDF, a JPG and a PNG. Each shows the reading method, the page count and the three measures (reading, AI, rules).
5. Upload a `.txt` renamed to `.pdf`: it is refused with the file-type message. Upload a file over 8 MB: it is refused with the size message.
6. Letter Scanner → OFII sample: sender, summary and the date with its source sentence. Prefecture sample: the hand-off to a person, no draft.
7. Ask Alouette: "What is Revolut?" gets a general answer labelled as such; "What is the CAF?" gets an answer with an official source link; "I received an OQTF" gets the hand-off.
8. Response headers on `/`: `Content-Security-Policy` (with `'wasm-unsafe-eval'`, no `'unsafe-eval'`), `Strict-Transport-Security`, `X-Frame-Options: DENY`.
9. `npm audit --omit=dev` shows 0 vulnerabilities.

## 3. Before merging

- `npm run typecheck && npm test` pass (tests, the banned-word lint and the regular-expression safety rules).
- `npm run build` passes locally.
- No `.env*`, key, real document or request body in the diff.
