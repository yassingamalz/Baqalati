import type { Metadata } from "next";
import Link from "next/link";
import { Icon } from "@/components/icon";
import { StockList } from "@/components/stock-list";
import { StoreShell } from "@/components/store-shell";
import { db } from "@/db";
import { getI18n } from "@/lib/i18n-server";
import { listProducts } from "@/lib/products";
import { requireStore } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.stock };
}

export default async function Page() {
  const { store } = await requireStore();
  const { t } = await getI18n();
  const products = await listProducts(db, store.id);
  return (
    <StoreShell>
      <main className="mx-auto max-w-xl px-4 pb-10">
        <Link href="/stock/new" className="btn mb-3 w-full">
          <Icon name="plus" className="size-5" />
          {t.addProduct}
        </Link>
        {products.length === 0 ? (
          <p className="py-14 text-center text-muted">{t.noProducts}</p>
        ) : (
          <StockList products={products} />
        )}
        <p className="mt-6 text-center text-xs text-muted">
          {t.dataCredit}{" "}
          <a
            href="https://world.openfoodfacts.org"
            className="underline"
            rel="noreferrer"
          >
            Open Food Facts
          </a>{" "}
          (
          <a
            href="https://opendatacommons.org/licenses/odbl/1-0/"
            className="underline"
            rel="noreferrer"
          >
            ODbL
          </a>
          )
        </p>
      </main>
    </StoreShell>
  );
}
