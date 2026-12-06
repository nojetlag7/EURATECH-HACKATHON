/**
 * The model reads, the code decides: every value the AI says it found must be
 * present in the text that was actually read from the document. A value that
 * is not there is kept, but marked "not found in the text" and treated as not
 * readable by the rules. Pure code, no regular expressions.
 */
import { levenshtein, stripAccents } from "../engine/fuzzy";

const MONTHS_EN = ["january", "february", "march", "april", "may", "june", "july", "august", "september", "october", "november", "december"];
const MONTHS_FR = ["janvier", "fevrier", "mars", "avril", "mai", "juin", "juillet", "aout", "septembre", "octobre", "novembre", "decembre"];

function isAlnum(ch: string): boolean {
  return (ch >= "a" && ch <= "z") || (ch >= "0" && ch <= "9");
}

/** Lower case, no accents, every other character a single space. */
export function tokens(s: string): string[] {
  const t = stripAccents(s).toLowerCase();
  const out: string[] = [];
  let cur = "";
  for (const ch of t) {
    if (isAlnum(ch)) cur += ch;
    else if (cur) {
      out.push(cur);
      cur = "";
    }
  }
  if (cur) out.push(cur);
  return out;
}

function isIsoDate(v: string): boolean {
  if (v.length !== 10 || v[4] !== "-" || v[7] !== "-") return false;
  for (const i of [0, 1, 2, 3, 5, 6, 8, 9]) if (v[i] < "0" || v[i] > "9") return false;
  return true;
}

/** The ways a date is commonly printed, as token sequences. */
export function dateForms(iso: string): string[][] {
  const [y, m, d] = iso.split("-");
  const mi = Number(m) - 1;
  const dn = String(Number(d));
  const mn = String(Number(m));
  const forms: string[][] = [
    [d, m, y],
    [dn, mn, y],
    [d, m, y.slice(2)],
    [y, m, d],
    [y.slice(2) + m + d], // machine-readable zone: YYMMDD
    [d + m + y],
  ];
  if (MONTHS_EN[mi]) {
    for (const day of [d, dn]) {
      forms.push([day, MONTHS_EN[mi], y], [day, MONTHS_FR[mi], y], [day, MONTHS_EN[mi].slice(0, 3), y]);
    }
    if (dn === "1") forms.push(["1er", MONTHS_FR[mi], y]);
    forms.push([MONTHS_EN[mi], dn, y]);
  }
  return forms;
}

function containsSequence(hay: string[], seq: string[]): boolean {
  if (!seq.length) return false;
  for (let i = 0; i + seq.length <= hay.length; i++) {
    let ok = true;
    for (let j = 0; j < seq.length && ok; j++) ok = hay[i + j] === seq[j];
    if (ok) return true;
  }
  return false;
}

/** A token is found if it is in the text, allowing one OCR slip in words of 5 letters or more. */
function tokenFound(tok: string, hay: Set<string>): boolean {
  if (hay.has(tok)) return true;
  if (tok.length < 5) return false;
  for (const h of hay) if (Math.abs(h.length - tok.length) <= 1 && levenshtein(h, tok) <= 1) return true;
  return false;
}

/** Fields whose value the model derives (yes/no, codes), so they cannot be found word for word. */
const DERIVED = new Set(["signature_present", "currency", "language"]);

export function valueInText(field: string, value: string | null, text: string): boolean {
  if (value === null || value.trim() === "" || DERIVED.has(field)) return true;
  const hay = tokens(text);
  if (isIsoDate(value)) return dateForms(value).some((f) => containsSequence(hay, f));
  const want = tokens(value);
  if (!want.length) return true;
  const set = new Set(hay);
  return want.every((t) => tokenFound(t, set));
}

/** Fields whose value could not be found in the text that was read. */
export function ungroundedFields(fields: Record<string, { value: string | null }>, text: string): string[] {
  return Object.entries(fields)
    .filter(([name, f]) => !valueInText(name, f.value, text))
    .map(([name]) => name);
}

const ENTITIES: [string, string][] = [
  ["&amp;", "&"], ["&apos;", "'"], ["&#39;", "'"], ["&quot;", '"'], ["&nbsp;", " "], ["&lt;", "<"], ["&gt;", ">"],
  ["&eacute;", "é"], ["&egrave;", "è"], ["&ecirc;", "ê"], ["&euml;", "ë"], ["&agrave;", "à"], ["&acirc;", "â"],
  ["&ccedil;", "ç"], ["&icirc;", "î"], ["&iuml;", "ï"], ["&ocirc;", "ô"], ["&ugrave;", "ù"], ["&ucirc;", "û"],
  ["&Eacute;", "É"], ["&Egrave;", "È"], ["&Agrave;", "À"], ["&Ccedil;", "Ç"],
];

/** Models sometimes answer with HTML entities ("Universit&eacute;"). Turn them back into letters. */
export function plainValue(v: string | null): string | null {
  if (v === null || !v.includes("&")) return v;
  let out = v;
  for (const [e, ch] of ENTITIES) out = out.split(e).join(ch);
  return out;
}
