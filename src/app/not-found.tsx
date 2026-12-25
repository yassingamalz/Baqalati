import Link from "next/link";
import { getI18n } from "@/lib/i18n-server";

export default async function NotFound() {
  const { t } = await getI18n();
  return (
    <main className="mx-auto max-w-md px-5 py-24 text-center">
      <h1 className="text-2xl font-semibold">{t.pageNotFound}</h1>
      <Link href="/" className="btn mt-6">
        {t.goHome}
      </Link>
    </main>
  );
}
