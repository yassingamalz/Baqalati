"use client";

import { setLanguage } from "@/app/language-action";
import { LANGUAGES } from "@/lib/i18n";
import { useI18n } from "./i18n-provider";

export function LanguageSwitch() {
  const { lang } = useI18n();
  const other = lang === "ar" ? "it" : "ar";
  return (
    <button
      type="button"
      lang={other}
      className="px-2 py-3 text-sm"
      onClick={() => setLanguage(other)}
    >
      {LANGUAGES[other]}
    </button>
  );
}
