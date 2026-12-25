import { openDB, type DBSchema } from "idb";
import type { SaleInput } from "./sales";

/** What the till keeps of each product. */
export type TillProduct = {
  id: string;
  ean: string | null;
  name: string;
  size: string | null;
  soldBy: "piece" | "kg";
  price: number;
};

export type TicketLine = {
  key: string;
  productId: string | null;
  name: string;
  soldBy: "piece" | "kg";
  quantity: number;
  unitPrice: number;
};

export type QueuedSale = SaleInput & { rejected?: boolean };

interface TillDb extends DBSchema {
  products: { key: string; value: TillProduct[] };
  tickets: { key: string; value: TicketLine[] };
  sales: { key: string; value: QueuedSale; indexes: { store: string } };
}

const BATCH = 50;

const open = () =>
  openDB<TillDb>("baqalati", 1, {
    upgrade(db) {
      // Products and the ticket in progress are stored per shop.
      db.createObjectStore("products");
      db.createObjectStore("tickets");
      db.createObjectStore("sales", { keyPath: "id" }).createIndex(
        "store",
        "storeId",
      );
    },
  });

let connection: ReturnType<typeof open> | undefined;
const getDb = () => (connection ??= open());

export async function loadTill(storeId: string) {
  const db = await getDb();
  const [products, ticket] = await Promise.all([
    db.get("products", storeId),
    db.get("tickets", storeId),
  ]);
  return { products: products ?? [], ticket: ticket ?? [] };
}

/** Fetches fresh prices; returns null when offline or signed out. */
export async function refreshProducts(storeId: string) {
  const response = await fetch("/api/products").catch(() => null);
  if (!response?.ok) return null;
  const products: TillProduct[] = await response.json();
  await (await getDb()).put("products", products, storeId);
  return products;
}

export const saveTicket = async (storeId: string, lines: TicketLine[]) =>
  (await getDb()).put("tickets", lines, storeId);

/** Stores the sale and empties the ticket together, so neither happens alone. */
export async function queueSale(sale: QueuedSale) {
  const tx = (await getDb()).transaction(["sales", "tickets"], "readwrite");
  await Promise.all([
    tx.objectStore("sales").put(sale),
    tx.objectStore("tickets").put([], sale.storeId),
    tx.done,
  ]);
}

export type SyncState = {
  pending: number;
  rejected: number;
  problem: "offline" | "signed-out" | null;
};

/** Sends queued sales. A sale leaves the phone only once the server has it. */
async function syncSales(storeId: string): Promise<SyncState> {
  const db = await getDb();
  let problem: SyncState["problem"] = null;

  for (;;) {
    const queued = await db.getAllFromIndex("sales", "store", storeId);
    const batch = queued.filter((sale) => !sale.rejected).slice(0, BATCH);
    if (batch.length === 0) break;

    const response = await fetch("/api/sales", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(batch),
    }).catch(() => null);
    if (!response?.ok) {
      problem = response?.status === 401 ? "signed-out" : "offline";
      break;
    }
    const stored: boolean[] = await response.json();
    const tx = db.transaction("sales", "readwrite");
    await Promise.all([
      ...batch.map((sale, i) =>
        stored[i]
          ? tx.store.delete(sale.id)
          : tx.store.put({ ...sale, rejected: true }),
      ),
      tx.done,
    ]);
  }

  const left = await db.getAllFromIndex("sales", "store", storeId);
  const rejected = left.filter((sale) => sale.rejected).length;
  return { pending: left.length - rejected, rejected, problem };
}

let running: Promise<SyncState> = Promise.resolve({
  pending: 0,
  rejected: 0,
  problem: null,
});
/** One upload at a time; a call made during another waits and runs after it. */
export const sync = (storeId: string) =>
  (running = running.catch(() => null).then(() => syncSales(storeId)));

/** Clears the phone before sign-out; false if some sales were never sent. */
export async function clearPhone() {
  const db = await getDb();
  if ((await db.count("sales")) > 0) return false;
  await Promise.all([db.clear("products"), db.clear("tickets")]);
  await Promise.all((await caches.keys()).map((key) => caches.delete(key)));
  return true;
}
