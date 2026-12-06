/**
 * Cachet never asks for, keeps or sends a card number, an IBAN, a social security
 * number or a password. If a question contains one, it is replaced by "[removed]"
 * before the question is stored on the device or sent anywhere, and the person is told.
 * Pure and client-safe; the server runs it again.
 */
export type SensitiveKind = "number" | "iban" | "secret";

const IBAN = /\b[A-Z]{2}\d{2}(?:[ ]?[A-Z0-9]{4}){2,7}(?:[ ]?[A-Z0-9]{1,4})?\b/gi;
/** Long runs of digits: card numbers (13-19), social security numbers (13-15), account numbers. */
const LONG_NUMBER = /\b\d(?:[ .-]?\d){11,18}\b/g;
/** Longest first, so "pin code" is not read as "pin". */
const SECRET_WORDS = ["security code", "mot de passe", "code confidentiel", "code secret", "cryptogramme", "passcode", "password", "code pin", "pin code", "pin", "cvv", "cvc"];
const SECRET_CONNECTORS = ["is", "est", "was"];

function isAsciiWord(ch: string | undefined): boolean {
  if (!ch) return false;
  const c = ch.charCodeAt(0);
  return c === 95 || (c >= 48 && c <= 57) || (c >= 65 && c <= 90) || (c >= 97 && c <= 122);
}

function isSpaceUnit(ch: string): boolean {
  const c = ch.charCodeAt(0);
  return c === 0x09 || c === 0x0a || c === 0x0b || c === 0x0c || c === 0x0d || c === 0x20 || c === 0xa0 || c === 0x1680 || (c >= 0x2000 && c <= 0x200a) || c === 0x2028 || c === 0x2029 || c === 0x202f || c === 0x205f || c === 0x3000 || c === 0xfeff;
}

/** A secret word with a boundary on each side, same as `\b` around the old pattern. */
function secretWordAt(lower: string, i: number): string | undefined {
  for (const word of SECRET_WORDS) {
    if (!lower.startsWith(word, i)) continue;
    const before = i === 0 ? undefined : lower[i - 1];
    const after = lower[i + word.length];
    if (!isAsciiWord(before) && !isAsciiWord(after)) return word;
  }
  return undefined;
}

/**
 * The separator and the secret that follow a word: optional spaces, an optional
 * "is" / "est" / "was" / ":" / "=", more spaces, then at least three non-spaces.
 * One left-to-right pass, same result as the old pattern.
 */
function tokenFrom(text: string, j: number): { start: number; end: number } | null {
  while (j < text.length && isSpaceUnit(text[j])) j++;
  let k = j;
  while (k < text.length && !isSpaceUnit(text[k])) k++;
  if (k - j < 3) return null;
  return { start: j, end: k };
}

function secretTail(text: string, start: number): { end: number; sep: string } | null {
  let i = start;
  while (i < text.length && isSpaceUnit(text[i])) i++;
  const slice = text.slice(i, i + 3).toLowerCase();
  for (const c of SECRET_CONNECTORS) {
    if (!slice.startsWith(c)) continue;
    const token = tokenFrom(text, i + c.length);
    if (!token) continue;
    return { end: token.end, sep: text.slice(start, token.start) };
  }
  if (text[i] === ":" || text[i] === "=") {
    const token = tokenFrom(text, i + 1);
    if (token) return { end: token.end, sep: text.slice(start, token.start) };
  }
  const plain = tokenFrom(text, i);
  if (!plain) return null;
  return { end: plain.end, sep: text.slice(start, plain.start) };
}

/** "password: xyz", "my PIN is 1234", "mot de passe : abc", "code secret 1234", "CVV 123". */
function redactSecrets(text: string): { text: string; found: boolean } {
  const lower = text.toLowerCase();
  let out = "";
  let found = false;
  for (let i = 0; i < text.length; ) {
    const word = secretWordAt(lower, i);
    if (!word) {
      out += text[i];
      i++;
      continue;
    }
    const tail = secretTail(text, i + word.length);
    if (!tail) {
      out += text[i];
      i++;
      continue;
    }
    found = true;
    out += text.slice(i, i + word.length) + tail.sep + "[removed]";
    i = tail.end;
  }
  return { text: out, found };
}

export function redactSensitive(text: string): { text: string; found: SensitiveKind[] } {
  const found = new Set<SensitiveKind>();
  let out = text.replace(IBAN, (m) => {
    // An IBAN has at least some digits after the country code and checksum.
    if ((m.match(/\d/g) ?? []).length < 8) return m;
    found.add("iban");
    return "[removed]";
  });
  out = out.replace(LONG_NUMBER, () => {
    found.add("number");
    return "[removed]";
  });
  const secrets = redactSecrets(out);
  if (secrets.found) found.add("secret");
  out = secrets.text;
  return { text: out, found: [...found] };
}
