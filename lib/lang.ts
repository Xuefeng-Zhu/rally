export type Lang = "zh" | "en";

/** Chinese if CJK characters make up a meaningful share of the letters. */
export function detectLang(text: string): Lang {
  const cjk = (text.match(/[\u3400-\u9fff]/g) || []).length;
  const latin = (text.match(/[A-Za-z]/g) || []).length;
  if (cjk === 0) return "en";
  return cjk * 2 >= latin * 0.5 ? "zh" : "en";
}

/** Group language = majority over recent messages. */
export function groupLang(texts: string[]): Lang {
  let zh = 0, en = 0;
  for (const t of texts) (detectLang(t) === "zh" ? zh++ : en++);
  return zh > en ? "zh" : "en";
}
