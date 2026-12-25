"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { signIn, signUp } from "@/lib/auth-client";
import { normalizePhone, phoneToEmail } from "@/lib/phone";
import { useI18n } from "./i18n-provider";
import { LanguageSwitch } from "./language-switch";

export function AuthForm({ mode }: { mode: "login" | "register" }) {
  const { t } = useI18n();
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const isNew = mode === "register";

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const phone = normalizePhone(String(form.get("phone")));
    if (!phone) return setError(t.invalidPhone);

    setBusy(true);
    setError(null);
    const credentials = {
      email: phoneToEmail(phone),
      password: String(form.get("password")),
    };
    const result = await (
      isNew
        ? signUp.email({ ...credentials, name: String(form.get("name")).trim() })
        : signIn.email(credentials)
    ).catch(() => ({ error: { status: 0 } }));
    if (!result.error) {
      router.replace("/");
      return router.refresh();
    }

    setBusy(false);
    setError(
      {
        401: t.wrongCredentials,
        422: t.phoneTaken,
        429: t.tooManyAttempts,
      }[result.error.status] ?? t.somethingWrong,
    );
  }

  return (
    <main className="mx-auto flex min-h-dvh max-w-md flex-col px-5 py-6">
      <div className="flex items-center justify-between">
        <p className="text-xl font-semibold text-brand">{t.appName}</p>
        <LanguageSwitch />
      </div>
      <h1 className="mt-10 text-3xl font-semibold text-balance">{t.tagline}</h1>
      <p className="mt-2 text-muted">{t.taglineBody}</p>
      <form onSubmit={submit} className="mt-8 grid gap-4">
        {isNew && (
          <label>
            {t.yourName}
            <input
              name="name"
              required
              maxLength={80}
              autoComplete="name"
              className="field mt-1"
            />
          </label>
        )}
        <label>
          {t.phone}
          <input
            name="phone"
            type="tel"
            required
            autoComplete="tel"
            dir="ltr"
            className="field mt-1 rtl:text-right"
          />
        </label>
        <label>
          {t.password}
          <input
            name="password"
            type="password"
            required
            minLength={isNew ? 8 : undefined}
            maxLength={128}
            autoComplete={isNew ? "new-password" : "current-password"}
            className="field mt-1"
          />
          {isNew && (
            <span className="mt-1 block text-sm text-muted">
              {t.passwordHint}
            </span>
          )}
        </label>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <button className="btn" disabled={busy}>
          {isNew ? t.signUp : t.signIn}
        </button>
      </form>
      <p className="mt-6 text-center">
        {!isNew && `${t.noAccount} `}
        <Link
          href={isNew ? "/login" : "/register"}
          className="inline-block py-3 font-medium text-brand"
        >
          {isNew ? t.haveAccount : t.signUp}
        </Link>
      </p>
    </main>
  );
}
