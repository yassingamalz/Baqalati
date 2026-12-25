import type { Metadata } from "next";
import { RestockOrderCard } from "@/components/restock-order";
import { Shell } from "@/components/shell";
import { db } from "@/db";
import { getI18n } from "@/lib/i18n-server";
import { listRestockOrders } from "@/lib/restock";
import { getSession, requireSupplier } from "@/lib/session";
import { confirm, ship } from "../restock/actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.requests };
}

export default async function Page() {
  await requireSupplier();
  const session = await getSession();
  const { t, format } = await getI18n();
  const orders = await listRestockOrders(db);
  return (
    <Shell title={t.requests} storeId={session?.store?.id} supplier>
      <main className="mx-auto grid max-w-xl gap-3 px-4 pb-10">
        {orders.length === 0 && (
          <p className="py-14 text-center text-muted">{t.noRequests}</p>
        )}
        {orders.map((order) => (
          <RestockOrderCard
            // A new status brings a new form, with fresh quantities.
            key={order.id + order.status}
            order={order}
            t={t}
            format={format}
            showStore
            step={
              order.status === "open"
                ? {
                    action: confirm.bind(null, order.id),
                    submit: t.confirmOrder,
                    quantities: t.confirmedQuantity,
                  }
                : order.status === "confirmed"
                  ? { action: ship.bind(null, order.id), submit: t.markShipped }
                  : undefined
            }
          />
        ))}
      </main>
    </Shell>
  );
}
