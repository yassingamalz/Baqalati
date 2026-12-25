import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { afterAll, beforeEach, expect, test } from "vitest";
import type { Db } from "@/db";
import * as schema from "@/db/schema";
import { addProduct, getProduct, listProducts, updateProduct } from "@/lib/products";
import {
  confirmRestock,
  listRestockOrders,
  receiveRestock,
  shipRestock,
} from "@/lib/restock";
import { getSalesOfDay, recordSale, voidSale } from "@/lib/sales";
import { TEST_DATABASE_URL } from "./global-setup";

const db: Db = drizzle(TEST_DATABASE_URL, { schema });
afterAll(() => db.$client.end());

const EAN = "6221007026136";
let user: string;
let store: string;
let other: string;

beforeEach(async () => {
  await db.execute(sql`truncate users, stores, products cascade`);
  [{ id: user }] = await db
    .insert(schema.users)
    .values({ name: "Mona", email: "m@phone.baqalati.invalid" })
    .returning();
  [{ id: store }, { id: other }] = await db
    .insert(schema.stores)
    .values([
      { name: "A", phone: "+201012345678", address: "Giza" },
      { name: "B", phone: "+201112345678", address: "Cairo" },
    ])
    .returning();
});

const add = async (
  storeId: string,
  input: Partial<Parameters<typeof addProduct>[2]> = {},
) => {
  const id = await addProduct(db, storeId, {
    ean: EAN,
    name: "Cerelac",
    soldBy: "piece",
    price: 8500,
    cost: 7000,
    stock: 10,
    reorderPoint: null,
    reorderQuantity: null,
    ...input,
  });
  return id!;
};

const sale = (
  items: { productId: string | null; quantity: number; unitPrice?: number }[],
  overrides = {},
) => ({
  id: randomUUID(),
  storeId: store,
  soldAt: new Date(),
  cashReceived: null,
  items: items.map((i) => ({ name: "x", unitPrice: 8500, ...i })),
  ...overrides,
});

const stockOf = async (storeId: string, productId: string) =>
  (await getProduct(db, storeId, productId))?.stock;

test("two shops share a product but not its name, price or stock", async () => {
  const a = await add(store);
  const b = await add(other, { name: "سيريلاك", price: 9000, stock: 3 });
  expect(b).toBe(a);
  await recordSale(db, store, user, sale([{ productId: a, quantity: 2 }]));
  expect(await getProduct(db, store, a)).toMatchObject({
    name: "Cerelac",
    price: 8500,
    stock: 8,
  });
  expect(await getProduct(db, other, a)).toMatchObject({
    name: "سيريلاك",
    price: 9000,
    stock: 3,
  });
});

test("adding a barcode the shop already sells is refused", async () => {
  await add(store);
  expect(
    await addProduct(db, store, {
      ean: EAN,
      name: "Again",
      soldBy: "piece",
      price: 1,
      cost: null,
      stock: 1,
      reorderPoint: null,
      reorderQuantity: null,
    }),
  ).toBeNull();
});

test("the same sale sent many times at once counts once", async () => {
  const id = await add(store);
  const s = sale([{ productId: id, quantity: 1 }]);
  const results = await Promise.all(
    Array.from({ length: 6 }, () => recordSale(db, store, user, s)),
  );
  expect(results).toEqual(Array(6).fill(true));
  expect(await stockOf(store, id)).toBe(9);
});

test("sales at the same moment never lose stock or deadlock", async () => {
  const a = await add(store, { stock: 100 });
  const b = await add(store, { ean: null, name: "Bread", stock: 100 });
  await Promise.all(
    Array.from({ length: 20 }, (_, i) =>
      recordSale(
        db,
        store,
        user,
        sale(
          (i % 2 ? [a, b] : [b, a]).map((productId) => ({
            productId,
            quantity: 1,
          })),
        ),
      ),
    ),
  );
  expect(await stockOf(store, a)).toBe(80);
  expect(await stockOf(store, b)).toBe(80);
});

test("an offline sale is kept even when stock says there is none", async () => {
  const id = await add(store, { stock: 1 });
  await recordSale(db, store, user, sale([{ productId: id, quantity: 3 }]));
  expect(await stockOf(store, id)).toBe(-2);
});

test("a shop cannot sell another shop's product or reuse its sale", async () => {
  const theirs = await add(other);
  expect(
    await recordSale(db, store, user, sale([{ productId: theirs, quantity: 1 }])),
  ).toBe(false);
  const s = sale([{ productId: null, quantity: 1 }]);
  await recordSale(db, other, user, s);
  expect(await recordSale(db, store, user, s)).toBe(false);
  expect(await voidSale(db, store, s.id)).toBe(false);
});

test("a day's report leaves out voided sales, which return to stock once", async () => {
  const id = await add(store);
  const kept = sale([{ productId: id, quantity: 1 }]);
  const wrong = sale([
    { productId: id, quantity: 4 },
    { productId: null, quantity: 1, unitPrice: 500 },
  ]);
  await recordSale(db, store, user, kept);
  await recordSale(db, store, user, wrong);
  expect(await Promise.all([1, 2].map(() => voidSale(db, store, wrong.id)))).toContain(false);
  expect(await stockOf(store, id)).toBe(9);

  const today = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" }).format();
  const day = await getSalesOfDay(db, store, today);
  expect(day).toMatchObject({ count: 1, total: 8500, margin: 1500 });
  expect(day.sales).toHaveLength(2);
});

test("running low opens one request, which fills the shelf on arrival", async () => {
  const low = { reorderPoint: 5, reorderQuantity: 24 };
  const a = await add(store, low);
  const b = await add(store, { ean: null, name: "Eggs", ...low });
  await recordSale(db, store, user, sale([{ productId: a, quantity: 4 }]));
  expect(await listRestockOrders(db)).toHaveLength(0);

  await Promise.all(
    [a, b, a, b].map((productId) =>
      recordSale(db, store, user, sale([{ productId, quantity: 5 }])),
    ),
  );
  const [order, ...rest] = await listRestockOrders(db);
  expect(rest).toHaveLength(0);
  expect(order.items.map((i) => [i.productId, i.requested]).sort()).toEqual(
    [[a, 24], [b, 24]].sort(),
  );

  expect(await receiveRestock(db, store, order.id, {})).toBe(false);
  expect(await confirmRestock(db, order.id, { [a]: 12, [b]: 0 })).toBe(true);
  expect(await confirmRestock(db, order.id, {})).toBe(false);
  expect(await shipRestock(db, order.id)).toBe(true);
  expect(await receiveRestock(db, other, order.id, {})).toBe(false);
  expect(await receiveRestock(db, store, order.id, { [a]: 11 })).toBe(true);
  expect(await receiveRestock(db, store, order.id, { [a]: 11 })).toBe(false);

  expect(await stockOf(store, a)).toBe(7);
  expect(await stockOf(store, b)).toBe(0);
  // Eggs never came, so they are asked for again.
  const next = (await listRestockOrders(db, store)).filter((o) => o.status === "open");
  expect(next).toHaveLength(1);
  expect(next[0].items.map((i) => i.productId)).toEqual([b]);
});

test("counting the shelf corrects stock and leaves a trace", async () => {
  const id = await add(store);
  await updateProduct(db, store, id, {
    name: "Cerelac",
    price: 8800,
    cost: null,
    stock: 7,
    reorderPoint: null,
    reorderQuantity: null,
  });
  expect(await stockOf(store, id)).toBe(7);
  const ledger = await db.select().from(schema.stockMovements);
  expect(ledger.map((m) => [m.reason, m.delta])).toEqual([
    ["initial", 10],
    ["correction", -3],
  ]);
});

test("the database itself refuses to bypass the stock ledger", async () => {
  await add(store);
  await expect(db.update(schema.storeProducts).set({ stock: 99 })).rejects.toThrow();
  await expect(db.delete(schema.stockMovements)).rejects.toThrow();
  await expect(
    db.insert(schema.products).values({ name: "?", source: "store" }),
  ).rejects.toThrow();
  expect(await listProducts(db, store)).toHaveLength(1);
  expect(await db.$count(schema.products, eq(schema.products.ean, EAN))).toBe(1);
});
