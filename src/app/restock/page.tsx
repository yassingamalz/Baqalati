import type { Metadata } from "next";
import { RestockOrderCard } from "@/components/restock-order";
import { StoreShell } from "@/components/store-shell";
import { db } from "@/db";
import { getI18n } from "@/lib/i18n-server";
import { listRestockOrders } from "@/lib/restock";
import { requireStore } from "@/lib/session";
import { receive } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.restock };
}

export default async function Page() {
  const { store } = await requireStore();
  const { t, format } = await getI18n();
  const orders = await listRestockOrders(db, store.id);
  return (
    <StoreShell>
      <main className="mx-auto grid max-w-xl gap-3 px-4 pb-10">
        {orders.length === 0 && (
          <p className="py-14 text-center text-muted">{t.noRestocks}</p>
        )}
        {orders.map((order) => (
          <RestockOrderCard
            key={order.id}
            order={order}
            t={t}
            format={format}
            step={
              order.status === "shipped"
                ? {
                    action: receive.bind(null, order.id),
                    submit: t.markReceived,
                    quantities: t.receivedQuantity,
                  }
                : undefined
            }
          />
        ))}
      </main>
    </StoreShell>
  );
}
