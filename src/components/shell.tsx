"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useState } from "react";
import { signOut } from "@/lib/auth-client";
import { clearPhone, sync } from "@/lib/offline";
import { useI18n } from "./i18n-provider";
import { Icon } from "./icon";
import { LanguageSwitch } from "./language-switch";

const TABS = [
  { href: "/pos", label: "till", icon: "scan" },
  { href: "/stock", label: "stock", icon: "stock" },
  { href: "/restock", label: "restock", icon: "truck" },
  { href: "/sales", label: "sales", icon: "receipt" },
] as const;

export function Shell({
  title,
  storeId,
  supplier,
  children,
}: {
  title: string;
  /** Left out for a supplier who has no shop. */
  storeId?: string;
  supplier: boolean;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const path = usePathname();
  const router = useRouter();
  const [blocked, setBlocked] = useState(false);

  async function leave() {
    if (storeId) await sync(storeId).catch(() => undefined);
    if (!(await clearPhone())) return setBlocked(true);
    await signOut();
    router.replace("/login");
    router.refresh();
  }

  return (
    <>
      <header className="mb-4 border-b border-line bg-white">
        <div className="mx-auto max-w-xl px-4">
          <div className="flex min-h-14 items-center justify-between gap-3">
            <p dir="auto" className="truncate text-lg font-semibold">
              {title}
            </p>
            <div className="flex shrink-0 items-center gap-1 text-sm">
              {supplier && storeId && path !== "/supplier" && (
                <Link href="/supplier" className="px-2 py-3 text-brand">
                  {t.requests}
                </Link>
              )}
              <LanguageSwitch />
              <button type="button" className="px-2 py-3" onClick={leave}>
                {t.signOut}
              </button>
            </div>
          </div>
          {blocked && (
            <p role="alert" className="pb-3 text-sm text-danger">
              {t.cannotSignOut}
            </p>
          )}
          {storeId && (
            <nav className="grid grid-cols-4">
              {TABS.map((tab) => (
                <Link
                  key={tab.href}
                  href={tab.href}
                  aria-current={path.startsWith(tab.href) ? "page" : undefined}
                  className="flex min-h-14 flex-col items-center justify-center gap-0.5 border-b-3 border-transparent text-xs text-muted aria-[current]:border-brand aria-[current]:text-brand"
                >
                  <Icon name={tab.icon} className="size-6" />
                  {t[tab.label]}
                </Link>
              ))}
            </nav>
          )}
        </div>
      </header>
      {children}
    </>
  );
}
