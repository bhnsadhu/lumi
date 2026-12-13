// The text index needs the script of the query. The details response can
// still use the reader's interface language. No additional network calls.
const indexes: [RegExp, string][] = [
  [/\p{Script=Telugu}/u, "te"], [/\p{Script=Tamil}/u, "ta"],
  [/\p{Script=Malayalam}/u, "ml"], [/\p{Script=Kannada}/u, "kn"],
  [/\p{Script=Devanagari}/u, "hi"], [/\p{Script=Bengali}/u, "bn"],
  [/\p{Script=Gurmukhi}/u, "pa"], [/\p{Script=Gujarati}/u, "gu"],
  [/\p{Script=Oriya}/u, "or"], [/\p{Script=Hangul}/u, "ko"],
  [/[\p{Script=Hiragana}\p{Script=Katakana}]/u, "ja"], [/\p{Script=Han}/u, "zh"],
  [/\p{Script=Thai}/u, "th"], [/\p{Script=Arabic}/u, "ar"],
];
export function searchIndex(query: string, fallback: string) {
  return indexes.find(([pattern]) => pattern.test(query))?.[1] ?? fallback;
}

// Accent-insensitive for Latin names. Vowel marks distinguish words in
// Indic scripts, so removing all combining marks would merge distinct titles.
export function normalizeSearch(value: string): string {
  return value.normalize("NFD").replace(/(\p{Script=Latin})\p{M}+/gu, "$1")
    .normalize("NFC").toLowerCase().replace(/[\u200c\u200d]/g, "").trim();
}

const names = new Map<string, Intl.DisplayNames>();
export function languageName(code: string, locale: string) {
  if (!names.has(locale)) names.set(locale, new Intl.DisplayNames([locale], { type: "language" }));
  return names.get(locale)!.of(code) ?? code;
}

// Only cache facts for verified Wikidata matches for this session.
// Keep search details out of private backups and the account protocol.
const remote = new Map<string, string[]>();
export function rememberLanguages(id: string, codes: string[]) {
  const valid = [...new Set(codes.filter((code) => /^[a-z]{2,3}$/.test(code)))].slice(0, 16);
  if (!valid.length) return;
  if (remote.size >= 1000) remote.delete(remote.keys().next().value!);
  remote.set(id, valid);
}
export function clearLanguageCache() { remote.clear(); }
export function remoteLanguages(id: string) { return remote.get(id) ?? []; }
