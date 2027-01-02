import { createContext, createEffect, createSignal, onSettled, useContext, type ParentProps } from "solid-js";
import english from "../../frontend/src/i18n/en.json";

export const LOCALE_NAMES = {
  en: "English", ro: "Română", it: "Italiano", fr: "Français",
  es: "Español", de: "Deutsch", zh: "中文", ja: "日本語",
  nl: "Nederlands", pt: "Português", ru: "Русский", pl: "Polski",
};
export type Locale = keyof typeof LOCALE_NAMES;
export const SUPPORTED_LOCALES = Object.keys(LOCALE_NAMES) as Locale[];

type Dictionary = typeof english;
type Translate = (key: keyof Dictionary, values?: Record<string, string | number>) => string;
const dictionaries = import.meta.glob<Partial<Dictionary>>("../../frontend/src/i18n/*.json", { import: "default" });
const storageKey = "plumio_locale";

const I18nContext = createContext<{
  t: Translate;
  locale: () => Locale;
  setLocale: (locale: Locale) => void;
}>();

export function I18nProvider(props: ParentProps) {
  const [locale, setLocale] = createSignal<Locale>("en");
  const [dictionary, setDictionary] = createSignal(english);

  onSettled(() => {
    const preference = localStorage.getItem(storageKey) || navigator.language;
    const language = preference?.toLowerCase().split("-")[0];
    if (SUPPORTED_LOCALES.includes(language as Locale)) setLocale(language as Locale);
  });

  createEffect(locale, (language) => {
    document.documentElement.lang = language;
    if (language === "en") {
      setDictionary(english);
      return;
    }

    let active = true;
    const load = dictionaries[`../../frontend/src/i18n/${language}.json`];
    void load().then((dictionary) => {
      if (active) setDictionary({ ...english, ...dictionary });
    }).catch(() => {
      if (active) setDictionary(english);
    });
    return () => { active = false; };
  });

  return (
    <I18nContext value={{
      t: (key, values) => dictionary()[key].replace(/{{\s*(\w+)\s*}}/g,
        (placeholder, name: string) => String(values?.[name] ?? placeholder)),
      locale,
      setLocale: (language) => {
        localStorage.setItem(storageKey, language);
        setLocale(language);
      },
    }}>
      {props.children}
    </I18nContext>
  );
}

export function useI18n() {
  return useContext(I18nContext)!;
}
