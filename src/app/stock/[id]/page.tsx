import { notFound } from "next/navigation";
import { z } from "zod";
import { ActionForm } from "@/components/action-form";
import { ProductFields } from "@/components/product-fields";
import { StoreShell } from "@/components/store-shell";
import { db } from "@/db";
import { getI18n } from "@/lib/i18n-server";
import { getProduct } from "@/lib/products";
import { requireStore } from "@/lib/session";
import { deleteProduct, saveProduct } from "../actions";

export default async function Page({ params }: PageProps<"/stock/[id]">) {
  const { store } = await requireStore();
  const id = z.uuid().safeParse((await params).id);
  const product = id.success && (await getProduct(db, store.id, id.data));
  if (!product) notFound();
  const { t } = await getI18n();
  return (
    <StoreShell>
      <main className="mx-auto max-w-xl px-4 pb-10">
        <h1 dir="auto" className="text-xl font-semibold rtl:text-right">
          {product.name}
        </h1>
        <p dir="ltr" className="mb-4 text-sm text-muted rtl:text-right">
          {product.ean ?? ""}
        </p>
        <ActionForm
          action={saveProduct.bind(null, product.id)}
          submit={t.save}
          className="grid gap-4"
        >
          <ProductFields
            t={t}
            soldBy={product.soldBy}
            name={product.name}
            product={product}
          />
        </ActionForm>
        <form action={deleteProduct.bind(null, product.id)}>
          <button className="mt-3 min-h-12 w-full text-danger">{t.remove}</button>
        </form>
      </main>
    </StoreShell>
  );
}
