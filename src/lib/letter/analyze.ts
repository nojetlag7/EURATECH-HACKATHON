/**
 * Letter logic in CODE, after the model has read the letter:
 * - red-flag scan OR containsLegalDecision => stop, hand-off, NO draft reply
 * - otherwise a short formal French reply with [placeholders] and a translation
 */
import type { LetterAnalysis, LetterResult } from "../contracts";
import { scanRedFlags } from "../safety/redflags";
import { tokens } from "../ocr/grounding";

/** Share of a sentence's words that must be in the letter's text for the sentence to count as quoted from it. */
export const SENTENCE_FOUND = 0.8;

export function sentenceInText(sentence: string, text: string): boolean {
  const want = tokens(sentence);
  if (!want.length) return false;
  const have = new Set(tokens(text));
  let found = 0;
  for (const w of want) if (have.has(w)) found++;
  return found / want.length >= SENTENCE_FOUND;
}

/**
 * The code checks the model's reading against the text read on the device:
 * the letter's text is the OCR text, and a date stays only when the sentence it
 * comes from is really in the letter.
 */
export function groundLetter(a: LetterAnalysis, text: string): LetterAnalysis {
  return { ...a, extractedText: text, dates: a.dates.filter((d) => sentenceInText(d.sourceSentence, text)) };
}

export function earliestDeadline(a: LetterAnalysis): string | undefined {
  return a.dates.map((d) => d.date).sort()[0];
}

export function draftReply(a: LetterAnalysis): { fr: string; translation: string } {
  const docs = a.requestedDocuments.map((d) => d.label);
  const fr = [
    "[Votre prénom et nom]",
    "[Votre adresse]",
    "",
    `À l'attention de : ${a.sender}`,
    "Objet : réponse à votre courrier du [date du courrier]",
    "",
    "Madame, Monsieur,",
    "",
    "J'accuse réception de votre courrier et je vous en remercie.",
    docs.length ? `Je vous transmets les documents demandés : ${docs.join(", ")}.` : "Je reste à votre disposition pour tout complément d'information.",
    "Je vous confirme ma présence au rendez-vous indiqué, le cas échéant.",
    "",
    "Je vous prie d'agréer, Madame, Monsieur, l'expression de mes salutations distinguées.",
    "",
    "[Signature]",
  ].join("\n");
  const translation = [
    "[Your first name and surname]",
    "[Your address]",
    "",
    `For the attention of: ${a.sender}`,
    "Subject: reply to your letter of [letter date]",
    "",
    "Dear Sir or Madam,",
    "",
    "I acknowledge receipt of your letter and thank you.",
    docs.length ? `Please find the requested documents: ${docs.join(", ")}.` : "I remain available for any further information.",
    "I confirm that I will attend the appointment given, if any.",
    "",
    "Yours faithfully,",
    "",
    "[Signature]",
  ].join("\n");
  return { fr, translation };
}

export function decideLetter(a: LetterAnalysis): LetterResult {
  const redFlags = scanRedFlags(a.extractedText + " " + a.summary, a.sender);
  const stop = redFlags.length > 0 || a.containsLegalDecision;
  return {
    analysis: a,
    redFlags,
    stop,
    draftReply: stop ? undefined : draftReply(a),
    earliestDeadline: earliestDeadline(a),
  };
}
