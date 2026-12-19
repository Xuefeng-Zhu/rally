/**
 * Redaction for anything shown publicly (the /api/turns mirror).
 * Removes phone numbers, emails, URLs, street addresses, @handles, and any names we were told about
 * (participant display names, mention text). People are shown only as hashed ids.
 */
const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi;
const URL_RE = /\bhttps?:\/\/\S+|\bwww\.\S+/gi;
// +1 (415) 555-0100, 415.555.0100, 4155550100, +44 20 7946 0958, 138 0013 8000 ...
const PHONE = /(?:\+?\d[\d\s().-]{7,}\d)/g;
const STREET = /\b\d{1,6}\s+(?:[NSEW]{1,2}\s+)?(?:[A-Z0-9][\w'-]*\s+){0,4}(?:St|Street|Ave|Avenue|Rd|Road|Blvd|Boulevard|Dr|Drive|Ln|Lane|Way|Ct|Court|Pl|Place|Pkwy|Parkway|Hwy)\b\.?/gi;
const AT_HANDLE = /(^|\s)@(?!rally\b)[\p{L}\p{N}_.-]+/giu;
const ZH_ADDRESS = /[\u4e00-\u9fa5]{2,}(?:路|街|大道)\d+号/g;

const DATE_LIKE = /^\s*\d{4}[-/.]\d{1,2}[-/.]\d{1,2}(?:[\sT]+\d{1,2}(?:[:.]\d{2})?)?\s*$/;
function isPhoneLike(m: string): boolean {
  if (DATE_LIKE.test(m)) return false;
  return m.replace(/\D/g, "").length >= 7;
}

function escapeRe(s: string) {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

export function redactText(input: string, names: string[] = []): string {
  let t = input ?? "";
  t = t.replace(/\b(?:join|start)\s+[a-z0-9]{6,12}\b/gi, "[invite]");
  t = t.replace(EMAIL, "[email]");
  t = t.replace(URL_RE, "[link]");
  t = t.replace(STREET, "[address]");
  t = t.replace(ZH_ADDRESS, "[address]");
  t = t.replace(PHONE, (m) => (isPhoneLike(m) ? "[phone]" : m));
  t = t.replace(AT_HANDLE, "$1@[name]");
  const cleaned = names.map((n) => n.trim()).filter((n) => n.length >= 2 && !/^rally$/i.test(n));
  for (const n of cleaned.sort((a, b) => b.length - a.length)) {
    t = t.replace(new RegExp(escapeRe(n), "gi"), "[name]");
  }
  return t.length > 280 ? t.slice(0, 277) + "..." : t;
}

/** True if the text still contains something that looks like PII (used in tests and as a final guard). */
export function looksLikePII(text: string): boolean {
  EMAIL.lastIndex = 0; PHONE.lastIndex = 0;
  if (EMAIL.test(text)) return true;
  const phones = text.match(PHONE) || [];
  return phones.some(isPhoneLike);
}
