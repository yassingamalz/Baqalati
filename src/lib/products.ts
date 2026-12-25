import { and, asc, eq, isNotNull, sql } from "drizzle-orm";
import type { Db } from "@/db";
import { products, stockMovements, storeProducts } from "@/db/schema";
import { requestRestock } from "./restock";

const displayName = sql<string>`coalesce(${storeProducts.customName}, ${products.name})`;

const productFields = {
  id: products.id,
  ean: products.ean,
  name: displayName,
  brand: products.brand,
  size: products.size,
  soldBy: products.soldBy,
  price: storeProducts.price,
  cost: storeProducts.cost,
  stock: storeProducts.stock,
  reorderPoint: storeProducts.reorderPoint,
  reorderQuantity: storeProducts.reorderQuantity,
};

export type StoreProduct = Awaited<ReturnType<typeof listProducts>>[number];

export const listProducts = (db: Db, storeId: string) =>
  db
    .select(productFields)
    .from(storeProducts)
    .innerJoin(products, eq(products.id, storeProducts.productId))
    .where(and(eq(storeProducts.storeId, storeId), eq(storeProducts.active, true)))
    .orderBy(asc(displayName));

export async function getProduct(db: Db, storeId: string, productId: string) {
  const [product] = await db
    .select(productFields)
    .from(storeProducts)
    .innerJoin(products, eq(products.id, storeProducts.productId))
    .where(
      and(
        eq(storeProducts.storeId, storeId),
        eq(storeProducts.productId, productId),
        eq(storeProducts.active, true),
      ),
    );
  return product;
}

/** Looks a barcode up in the shared catalog. */
export async function findInCatalog(db: Db, ean: string) {
  const [product] = await db
    .select({
      id: products.id,
      name: products.name,
      brand: products.brand,
      size: products.size,
      soldBy: products.soldBy,
    })
    .from(products)
    .where(and(eq(products.ean, ean), isNotNull(products.ean)));
  return product;
}

export type ProductTerms = {
  name: string;
  price: number;
  cost: number | null;
  stock: number;
  reorderPoint: number | null;
  reorderQuantity: number | null;
};

/** Returns the product id, or null if the shop already sells this barcode. */
export async function addProduct(
  db: Db,
  storeId: string,
  input: ProductTerms & { ean: string | null; soldBy: "piece" | "kg" },
): Promise<string | null> {
  return db.transaction(async (tx) => {
    let shared: { id: string; name: string } | undefined;
    if (input.ean) {
      // The first shop to meet an unknown barcode adds it for everyone.
      await tx
        .insert(products)
        .values({
          ean: input.ean,
          name: input.name,
          soldBy: input.soldBy,
          source: "store",
        })
        .onConflictDoNothing({ target: products.ean });
      [shared] = await tx
        .select({ id: products.id, name: products.name })
        .from(products)
        .where(eq(products.ean, input.ean));
    } else {
      [shared] = await tx
        .insert(products)
        .values({
          ownerStoreId: storeId,
          name: input.name,
          soldBy: input.soldBy,
          source: "store",
        })
        .returning({ id: products.id, name: products.name });
    }

    const terms = {
      customName: input.name === shared.name ? null : input.name,
      price: input.price,
      cost: input.cost,
      reorderPoint: input.reorderPoint,
      reorderQuantity: input.reorderQuantity,
      active: true,
    };
    // A product removed earlier comes back with its history.
    const [added] = await tx
      .insert(storeProducts)
      .values({ storeId, productId: shared.id, ...terms })
      .onConflictDoUpdate({
        target: [storeProducts.storeId, storeProducts.productId],
        set: terms,
        setWhere: eq(storeProducts.active, false),
      })
      .returning({ stock: storeProducts.stock });
    if (!added) return null;

    const delta = input.stock - added.stock;
    if (delta !== 0) {
      await tx.insert(stockMovements).values({
        storeId,
        productId: shared.id,
        delta,
        reason: "initial",
      });
    }
    await requestRestock(tx, storeId);
    return shared.id;
  });
}

/** `stock` is what the shopkeeper counted on the shelf. */
export async function updateProduct(
  db: Db,
  storeId: string,
  productId: string,
  { stock, name, ...terms }: ProductTerms,
): Promise<boolean> {
  return db.transaction(async (tx) => {
    const [current] = await tx
      .select({ stock: storeProducts.stock, sharedName: products.name })
      .from(storeProducts)
      .innerJoin(products, eq(products.id, storeProducts.productId))
      .where(
        and(
          eq(storeProducts.storeId, storeId),
          eq(storeProducts.productId, productId),
        ),
      )
      .for("update", { of: storeProducts });
    if (!current) return false;

    await tx
      .update(storeProducts)
      .set({ ...terms, customName: name === current.sharedName ? null : name })
      .where(
        and(
          eq(storeProducts.storeId, storeId),
          eq(storeProducts.productId, productId),
        ),
      );
    if (stock !== current.stock) {
      await tx.insert(stockMovements).values({
        storeId,
        productId,
        delta: stock - current.stock,
        reason: "correction",
      });
    }
    await requestRestock(tx, storeId);
    return true;
  });
}

/** Past sales still refer to the product, so it is hidden, not deleted. */
export const removeProduct = (db: Db, storeId: string, productId: string) =>
  db
    .update(storeProducts)
    .set({ active: false })
    .where(
      and(
        eq(storeProducts.storeId, storeId),
        eq(storeProducts.productId, productId),
      ),
    );
