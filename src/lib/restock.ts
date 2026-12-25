import { and, asc, desc, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db, Tx } from "@/db";
import {
  products,
  restockItems,
  restockOrders,
  stockMovements,
  storeProducts,
  stores,
} from "@/db/schema";

/**
 * Adds every product at or below its reorder point to the shop's open request,
 * unless a request already on its way includes it. Call it after any change to
 * stock or reorder points, inside the same transaction.
 */
export async function requestRestock(tx: Tx, storeId: string) {
  // One caller per shop at a time, or two sales could ask for the same product.
  await tx.execute(
    sql`select 1 from ${stores} where ${stores.id} = ${storeId} for no key update`,
  );
  const missing = await tx
    .select({
      productId: storeProducts.productId,
      requested: sql<number>`${storeProducts.reorderQuantity}`.mapWith(Number),
    })
    .from(storeProducts)
    .where(
      and(
        eq(storeProducts.storeId, storeId),
        eq(storeProducts.active, true),
        sql`${storeProducts.stock} <= ${storeProducts.reorderPoint}`,
        sql`not exists (
          select 1 from ${restockItems}
          join ${restockOrders} on ${restockOrders.id} = ${restockItems.orderId}
          where ${restockItems.storeId} = ${storeProducts.storeId}
            and ${restockItems.productId} = ${storeProducts.productId}
            and ${restockOrders.status} <> 'received'
        )`,
      ),
    );
  if (missing.length === 0) return;

  const openOrder = () =>
    tx
      .select({ id: restockOrders.id })
      .from(restockOrders)
      .where(
        and(eq(restockOrders.storeId, storeId), eq(restockOrders.status, "open")),
      )
      // Waits for a supplier who is confirming this request right now.
      .for("update");
  let [order] = await openOrder();
  if (!order) {
    [order] = await tx
      .insert(restockOrders)
      .values({ storeId })
      .returning({ id: restockOrders.id });
  }
  await tx
    .insert(restockItems)
    .values(missing.map((item) => ({ orderId: order.id, storeId, ...item })));
}

export type RestockOrder = Awaited<ReturnType<typeof listRestockOrders>>[number];

/** Newest first. Without a shop, returns the requests of every shop. */
export async function listRestockOrders(db: Db, storeId?: string) {
  const orders = await db
    .select({
      id: restockOrders.id,
      number: restockOrders.number,
      status: restockOrders.status,
      createdAt: restockOrders.createdAt,
      store: { name: stores.name, phone: stores.phone, address: stores.address },
    })
    .from(restockOrders)
    .innerJoin(stores, eq(stores.id, restockOrders.storeId))
    .where(storeId ? eq(restockOrders.storeId, storeId) : undefined)
    .orderBy(
      sql`${restockOrders.status} = 'received'`,
      desc(restockOrders.createdAt),
    )
    .limit(100);
  if (orders.length === 0) return [];

  const items = await db
    .select({
      orderId: restockItems.orderId,
      productId: restockItems.productId,
      name: sql<string>`coalesce(${storeProducts.customName}, ${products.name})`,
      ean: products.ean,
      size: products.size,
      soldBy: products.soldBy,
      requested: restockItems.requested,
      confirmed: restockItems.confirmed,
      received: restockItems.received,
    })
    .from(restockItems)
    .innerJoin(products, eq(products.id, restockItems.productId))
    .innerJoin(
      storeProducts,
      and(
        eq(storeProducts.storeId, restockItems.storeId),
        eq(storeProducts.productId, restockItems.productId),
      ),
    )
    .where(
      inArray(
        restockItems.orderId,
        orders.map((o) => o.id),
      ),
    )
    .orderBy(asc(products.name));
  const byOrder = Map.groupBy(items, (item) => item.orderId);
  return orders.map((o) => ({ ...o, items: byOrder.get(o.id) ?? [] }));
}

type Quantities = Record<string, number>;

async function setQuantities(
  tx: Tx,
  orderId: string,
  column: "confirmed" | "received",
  quantities: Quantities,
) {
  const items = await tx
    .select()
    .from(restockItems)
    .where(eq(restockItems.orderId, orderId))
    .orderBy(asc(restockItems.productId));
  for (const item of items) {
    // A product that joined after the page was opened keeps the known quantity.
    item[column] =
      quantities[item.productId] ?? item.confirmed ?? item.requested;
    await tx
      .update(restockItems)
      .set({ [column]: item[column] })
      .where(
        and(
          eq(restockItems.orderId, orderId),
          eq(restockItems.productId, item.productId),
        ),
      );
  }
  return items;
}

/** Supplier: accepts the request with the quantities that can be sent. */
export const confirmRestock = (db: Db, orderId: string, confirmed: Quantities) =>
  db.transaction(async (tx) => {
    const [order] = await tx
      .update(restockOrders)
      .set({ status: "confirmed", confirmedAt: new Date() })
      .where(
        and(eq(restockOrders.id, orderId), eq(restockOrders.status, "open")),
      )
      .returning({ id: restockOrders.id });
    if (!order) return false;
    await setQuantities(tx, orderId, "confirmed", confirmed);
    return true;
  });

/** Supplier: the goods have left. */
export async function shipRestock(db: Db, orderId: string) {
  const shipped = await db
    .update(restockOrders)
    .set({ status: "shipped", shippedAt: new Date() })
    .where(
      and(eq(restockOrders.id, orderId), eq(restockOrders.status, "confirmed")),
    )
    .returning({ id: restockOrders.id });
  return shipped.length > 0;
}

/** Shop: the goods are here, so the counted quantities go into stock. */
export const receiveRestock = (
  db: Db,
  storeId: string,
  orderId: string,
  received: Quantities,
) =>
  db.transaction(async (tx) => {
    const [order] = await tx
      .update(restockOrders)
      .set({ status: "received", receivedAt: new Date() })
      .where(
        and(
          eq(restockOrders.id, orderId),
          eq(restockOrders.storeId, storeId),
          eq(restockOrders.status, "shipped"),
        ),
      )
      .returning({ id: restockOrders.id });
    if (!order) return false;

    const items = await setQuantities(tx, orderId, "received", received);
    const movements = items
      .filter((item) => item.received)
      .map((item) => ({
        storeId,
        productId: item.productId,
        delta: item.received!,
        reason: "restock" as const,
        restockOrderId: orderId,
      }));
    if (movements.length > 0) await tx.insert(stockMovements).values(movements);
    // Whatever did not arrive starts a new request.
    await requestRestock(tx, storeId);
    return true;
  });

/** Requests still waiting for the supplier or on their way. */
export const countActiveRestocks = (db: Db, storeId: string) =>
  db.$count(
    restockOrders,
    and(eq(restockOrders.storeId, storeId), ne(restockOrders.status, "received")),
  );
