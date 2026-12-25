import { and, asc, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { z } from "zod";
import type { Db } from "@/db";
import {
  products,
  saleItems,
  sales,
  stockMovements,
  storeProducts,
} from "@/db/schema";
import { lineTotal } from "./number";
import { requestRestock } from "./restock";

const piastres = z.number().int().positive().max(100_000_000);

export const saleSchema = z.object({
  id: z.uuid(),
  storeId: z.uuid(),
  soldAt: z.coerce.date(),
  cashReceived: piastres.nullable(),
  items: z
    .array(
      z.object({
        productId: z.uuid().nullable(),
        name: z.string().trim().min(1).max(200),
        quantity: z.number().positive().max(100_000).multipleOf(0.001),
        unitPrice: piastres,
      }),
    )
    .min(1)
    .max(500),
});
export type SaleInput = z.input<typeof saleSchema>;

/** Totals per product, always in the same order so two sales cannot deadlock. */
function quantitiesByProduct(
  items: { productId: string | null; quantity: number }[],
) {
  const totals = new Map<string, number>();
  for (const { productId, quantity } of items) {
    if (!productId) continue;
    const sum = (totals.get(productId) ?? 0) + quantity;
    totals.set(productId, Math.round(sum * 1000) / 1000);
  }
  return [...totals].sort(([a], [b]) => (a < b ? -1 : 1));
}

/**
 * Records a sale that already happened at the counter, so the price charged and
 * a stock below zero are accepted. Sending the same sale again changes nothing.
 * Returns false when the sale can never be stored.
 */
export async function recordSale(
  db: Db,
  storeId: string,
  cashierId: string,
  sale: z.output<typeof saleSchema>,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const total = sale.items.reduce(
      (sum, item) => sum + lineTotal(item.unitPrice, item.quantity),
      0,
    );
    const quantities = quantitiesByProduct(sale.items);
    const known = quantities.length
      ? await tx
          .select({ id: storeProducts.productId, cost: storeProducts.cost })
          .from(storeProducts)
          .where(
            and(
              eq(storeProducts.storeId, storeId),
              inArray(
                storeProducts.productId,
                quantities.map(([id]) => id),
              ),
            ),
          )
      : [];
    if (
      known.length !== quantities.length ||
      total <= 0 ||
      (sale.cashReceived !== null && sale.cashReceived < total)
    ) {
      return false;
    }

    const now = new Date();
    const [inserted] = await tx
      .insert(sales)
      .values({
        id: sale.id,
        storeId,
        cashierId,
        total,
        cashReceived: sale.cashReceived,
        // A phone with its clock ahead must not sell in the future.
        soldAt: sale.soldAt < now ? sale.soldAt : now,
      })
      .onConflictDoNothing({ target: sales.id })
      .returning({ id: sales.id });
    if (!inserted) {
      const [existing] = await tx
        .select({ id: sales.id })
        .from(sales)
        .where(and(eq(sales.id, sale.id), eq(sales.storeId, storeId)));
      return existing !== undefined;
    }

    const costs = new Map(known.map((p) => [p.id, p.cost]));
    await tx.insert(saleItems).values(
      sale.items.map((item, line) => ({
        saleId: sale.id,
        line,
        storeId,
        ...item,
        unitCost: item.productId ? (costs.get(item.productId) ?? null) : null,
        total: lineTotal(item.unitPrice, item.quantity),
      })),
    );
    if (quantities.length > 0) {
      await tx.insert(stockMovements).values(
        quantities.map(([productId, quantity]) => ({
          storeId,
          productId,
          delta: -quantity,
          reason: "sale" as const,
          saleId: sale.id,
        })),
      );
    }
    await requestRestock(tx, storeId);
    return true;
  });
}

/** Cancels a sale made by mistake and puts its goods back in stock. */
export const voidSale = (db: Db, storeId: string, saleId: string) =>
  db.transaction(async (tx) => {
    const [sale] = await tx
      .update(sales)
      .set({ voidedAt: new Date() })
      .where(
        and(
          eq(sales.id, saleId),
          eq(sales.storeId, storeId),
          isNull(sales.voidedAt),
        ),
      )
      .returning({ id: sales.id });
    if (!sale) return false;
    const items = await tx
      .select({ productId: saleItems.productId, quantity: saleItems.quantity })
      .from(saleItems)
      .where(eq(saleItems.saleId, saleId));
    const quantities = quantitiesByProduct(items);
    if (quantities.length > 0) {
      await tx.insert(stockMovements).values(
        quantities.map(([productId, delta]) => ({
          storeId,
          productId,
          delta,
          reason: "sale_void" as const,
          saleId,
        })),
      );
    }
    return true;
  });

/** Sales of one calendar day in Egypt, given as YYYY-MM-DD. */
export async function getSalesOfDay(db: Db, storeId: string, day: string) {
  const list = await db
    .select()
    .from(sales)
    .where(
      and(
        eq(sales.storeId, storeId),
        sql`${sales.soldAt} >= ${day}::timestamp at time zone 'Africa/Cairo'`,
        sql`${sales.soldAt} < (${day}::timestamp + interval '1 day') at time zone 'Africa/Cairo'`,
      ),
    )
    .orderBy(desc(sales.soldAt));
  const items = list.length
    ? await db
        .select({
          saleId: saleItems.saleId,
          name: saleItems.name,
          quantity: saleItems.quantity,
          soldBy: products.soldBy,
          unitCost: saleItems.unitCost,
          total: saleItems.total,
        })
        .from(saleItems)
        .leftJoin(products, eq(products.id, saleItems.productId))
        .where(
          inArray(
            saleItems.saleId,
            list.map((s) => s.id),
          ),
        )
        .orderBy(asc(saleItems.line))
    : [];
  const bySale = Map.groupBy(items, (item) => item.saleId);
  const withItems = list.map((s) => ({ ...s, items: bySale.get(s.id) ?? [] }));

  const valid = withItems.filter((s) => !s.voidedAt);
  const costed = valid
    .flatMap((s) => s.items)
    .filter((item) => item.unitCost !== null);
  return {
    sales: withItems,
    count: valid.length,
    total: valid.reduce((sum, s) => sum + s.total, 0),
    /** Only for products with a known cost; null when there are none. */
    margin: costed.length
      ? costed.reduce(
          (sum, i) => sum + i.total - lineTotal(i.unitCost!, i.quantity),
          0,
        )
      : null,
  };
}
