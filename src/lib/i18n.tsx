import { createContext, useContext, useState, type ReactNode } from "react";
import { english, type Messages } from "./messages";
import { spanish } from "./messages.es";
import { french } from "./messages.fr";

export const languages = { en: "English", es: "Español", fr: "Français" };
export type Language = keyof typeof languages;
export type Message = keyof Messages;
const localeKey = "lumi-language";
const dictionaries: Record<Language, Messages> = { en: english, es: spanish, fr: french };
const genreNames: Record<string, Message> = {
  Action: "action", Adventure: "adventure", Animation: "animation", Comedy: "comedy",
  Drama: "drama", Fantasy: "fantasy", Music: "music", Romance: "romance",
  "Sci-Fi": "sciFi", Thriller: "thriller",
};

function initialLanguage(): Language {
  const browser = navigator.language.split("-")[0];
  let choice: string | null = null;
  try {
    choice = localStorage.getItem(localeKey);
  } catch {
    // The app can still be used in memory.
  }
  const language = choice || browser;
  return language === "es" || language === "fr" ? language : "en";
}

function useLanguage() {
  const [language, setLanguage] = useState(initialLanguage);
  const translate = (key: Message, params: Record<string, string | number> = {}) =>
    dictionaries[language][key].replace(/\{(\w+)\}/g, (token, name) => String(params[name] ?? token));

  function changeLanguage(next: Language) {
    setLanguage(next);
    try {
      localStorage.setItem(localeKey, next);
    } catch {
      // Language preference remains active for this session.
    }
  }

  function genreName(genre: string): string {
    return Object.hasOwn(genreNames, genre) ? translate(genreNames[genre]) : genre;
  }

  return { language, changeLanguage, t: translate, genreName };
}

const Locale = createContext<ReturnType<typeof useLanguage> | null>(null);

export function LocaleProvider({ children }: { children: ReactNode }) {
  return <Locale.Provider value={useLanguage()}>{children}</Locale.Provider>;
}

export function useLocale() {
  const locale = useContext(Locale);
  if (!locale) throw new Error("Locale provider missing");
  return locale;
}
