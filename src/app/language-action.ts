"use server";

import { cookies } from "next/headers";
import { isLang } from "@/lib/i18n";

export async function setLanguage(lang: string) {
  if (!isLang(lang)) return;
  (await cookies()).set("lang", lang, {
    maxAge: 60 * 60 * 24 * 365,
    sameSite: "lax",
  });
}
