import { cookies } from "next/headers";
import { dictionaries, getFormatters, isLang } from "./i18n";

export async function getI18n() {
  const saved = (await cookies()).get("lang")?.value;
  const lang = isLang(saved) ? saved : "ar";
  return { lang, t: dictionaries[lang], format: getFormatters(lang) };
}
