"use client";

import { createContext, use, useMemo } from "react";
import {
  dictionaries,
  getFormatters,
  type Dictionary,
  type Formatters,
  type Lang,
} from "@/lib/i18n";

const I18nContext = createContext<{
  lang: Lang;
  t: Dictionary;
  format: Formatters;
} | null>(null);

export function I18nProvider({
  lang,
  children,
}: {
  lang: Lang;
  children: React.ReactNode;
}) {
  const value = useMemo(
    () => ({ lang, t: dictionaries[lang], format: getFormatters(lang) }),
    [lang],
  );
  return <I18nContext value={value}>{children}</I18nContext>;
}

export function useI18n() {
  const value = use(I18nContext);
  if (!value) throw new Error("useI18n needs an I18nProvider");
  return value;
}
