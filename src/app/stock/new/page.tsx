import type { Metadata } from "next";
import { NewProduct } from "@/components/new-product";
import { StoreShell } from "@/components/store-shell";
import { getI18n } from "@/lib/i18n-server";
import { requireStore } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.addProduct };
}

export default async function Page({ searchParams }: PageProps<"/stock/new">) {
  await requireStore();
  const { ean } = await searchParams;
  const { t } = await getI18n();
  return (
    <StoreShell>
      <main className="mx-auto max-w-xl px-4 pb-10">
        <h1 className="mb-4 text-xl font-semibold">{t.addProduct}</h1>
        <NewProduct ean={typeof ean === "string" ? ean : undefined} />
      </main>
    </StoreShell>
  );
}
