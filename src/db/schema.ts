import { sql } from "drizzle-orm";
import {
  bigint,
  boolean,
  check,
  foreignKey,
  index,
  integer,
  numeric,
  pgEnum,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uniqueIndex,
  uuid,
} from "drizzle-orm/pg-core";

const id = () => uuid("id").primaryKey().defaultRandom();
const instant = (name: string) => timestamp(name, { withTimezone: true });
const createdAt = () => instant("created_at").notNull().defaultNow();
const updatedAt = () =>
  instant("updated_at")
    .notNull()
    .defaultNow()
    .$onUpdate(() => new Date());
/** Pieces or kilograms, to the gram. */
const quantity = (name: string) =>
  numeric(name, { precision: 12, scale: 3, mode: "number" });

export const userRole = pgEnum("user_role", ["shopkeeper", "supplier"]);
export const soldBy = pgEnum("sold_by", ["piece", "kg"]);
export const productSource = pgEnum("product_source", [
  "openfoodfacts",
  "openbeautyfacts",
  "openproductsfacts",
  "store",
]);
export const stockReason = pgEnum("stock_reason", [
  "initial",
  "sale",
  "sale_void",
  "restock",
  "correction",
]);
export const restockStatus = pgEnum("restock_status", [
  "open",
  "confirmed",
  "shipped",
  "received",
]);

/* ---------- Accounts (tables used by Better Auth) ---------- */

export const users = pgTable("users", {
  id: id(),
  name: text("name").notNull(),
  /** Derived from the phone number: see lib/phone.ts. */
  email: text("email").notNull().unique(),
  emailVerified: boolean("email_verified").notNull().default(false),
  image: text("image"),
  role: userRole("role").notNull().default("shopkeeper"),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

export const sessions = pgTable(
  "sessions",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    token: text("token").notNull().unique(),
    expiresAt: instant("expires_at").notNull(),
    ipAddress: text("ip_address"),
    userAgent: text("user_agent"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("sessions_user_idx").on(t.userId)],
);

export const accounts = pgTable(
  "accounts",
  {
    id: id(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    accountId: text("account_id").notNull(),
    providerId: text("provider_id").notNull(),
    accessToken: text("access_token"),
    refreshToken: text("refresh_token"),
    idToken: text("id_token"),
    accessTokenExpiresAt: instant("access_token_expires_at"),
    refreshTokenExpiresAt: instant("refresh_token_expires_at"),
    scope: text("scope"),
    password: text("password"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    unique("accounts_provider_key").on(t.providerId, t.accountId),
    index("accounts_user_idx").on(t.userId),
  ],
);

export const verifications = pgTable(
  "verifications",
  {
    id: id(),
    identifier: text("identifier").notNull(),
    value: text("value").notNull(),
    expiresAt: instant("expires_at").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("verifications_identifier_idx").on(t.identifier)],
);

export const rateLimits = pgTable("rate_limits", {
  id: id(),
  key: text("key").notNull().unique(),
  count: integer("count").notNull(),
  lastRequest: bigint("last_request", { mode: "number" }).notNull(),
});

/* ---------- Shops ---------- */

export const stores = pgTable("stores", {
  id: id(),
  name: text("name").notNull(),
  phone: text("phone").notNull(),
  address: text("address").notNull(),
  createdAt: createdAt(),
});

/** Several people can work in a shop; for now each person has one shop. */
export const storeMembers = pgTable(
  "store_members",
  {
    userId: uuid("user_id")
      .primaryKey()
      .references(() => users.id, { onDelete: "cascade" }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "cascade" }),
    createdAt: createdAt(),
  },
  (t) => [index("store_members_store_idx").on(t.storeId)],
);

/* ---------- Products ---------- */

/**
 * What a product is, never what it costs. Products with a barcode are shared by
 * every shop. Products without one (loose bread, eggs) belong to a single shop.
 */
export const products = pgTable(
  "products",
  {
    id: id(),
    /** EAN-8 or EAN-13; a 12-digit UPC is stored with a leading zero. */
    ean: text("ean").unique(),
    ownerStoreId: uuid("owner_store_id").references(() => stores.id, {
      onDelete: "restrict",
    }),
    name: text("name").notNull(),
    brand: text("brand"),
    size: text("size"),
    soldBy: soldBy("sold_by").notNull().default("piece"),
    source: productSource("source").notNull(),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    index("products_owner_idx").on(t.ownerStoreId),
    check("products_ean_format", sql`${t.ean} ~ '^([0-9]{8}|[0-9]{13})$'`),
    check(
      "products_shared_or_owned",
      sql`(${t.ean} is null) = (${t.ownerStoreId} is not null)`,
    ),
    check("products_name_not_blank", sql`btrim(${t.name}) <> ''`),
  ],
);

/** A shop's own price and stock for a product. Money is in piastres. */
export const storeProducts = pgTable(
  "store_products",
  {
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    productId: uuid("product_id")
      .notNull()
      .references(() => products.id, { onDelete: "restrict" }),
    /** The shop's own name for the product, when the shared one is unclear. */
    customName: text("custom_name"),
    price: integer("price").notNull(),
    cost: integer("cost"),
    /**
     * Changed only by the trigger on stock_movements. It may go below zero: a
     * sale made offline has already happened, whatever the count says.
     */
    stock: quantity("stock").notNull().default(0),
    /** At or below this level a restock request starts. Null turns it off. */
    reorderPoint: quantity("reorder_point"),
    reorderQuantity: quantity("reorder_quantity"),
    active: boolean("active").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    primaryKey({ columns: [t.storeId, t.productId] }),
    index("store_products_product_idx").on(t.productId),
    check("store_products_price", sql`${t.price} > 0`),
    check("store_products_cost", sql`${t.cost} >= 0`),
    check(
      "store_products_reorder",
      sql`(${t.reorderPoint} is null and ${t.reorderQuantity} is null)
        or (${t.reorderPoint} is not null and ${t.reorderQuantity} is not null
          and ${t.reorderPoint} >= 0 and ${t.reorderQuantity} > 0)`,
    ),
  ],
);

/* ---------- Till ---------- */

/** The phone creates the id, so sending the same sale twice is harmless. */
export const sales = pgTable(
  "sales",
  {
    id: uuid("id").primaryKey(),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    cashierId: uuid("cashier_id").references(() => users.id, {
      onDelete: "set null",
    }),
    total: integer("total").notNull(),
    cashReceived: integer("cash_received"),
    /** When the customer paid, by the phone's clock. */
    soldAt: instant("sold_at").notNull(),
    /** When the sale reached the server. */
    createdAt: createdAt(),
    voidedAt: instant("voided_at"),
  },
  (t) => [
    unique("sales_store_key").on(t.storeId, t.id),
    index("sales_store_sold_idx").on(t.storeId, t.soldAt),
    check("sales_total", sql`${t.total} > 0`),
    check("sales_cash", sql`${t.cashReceived} >= ${t.total}`),
  ],
);

/** Name and price are copies: later changes never rewrite a past sale. */
export const saleItems = pgTable(
  "sale_items",
  {
    saleId: uuid("sale_id").notNull(),
    line: smallint("line").notNull(),
    storeId: uuid("store_id").notNull(),
    /** Null for an amount typed by hand. */
    productId: uuid("product_id"),
    name: text("name").notNull(),
    quantity: quantity("quantity").notNull(),
    unitPrice: integer("unit_price").notNull(),
    unitCost: integer("unit_cost"),
    total: integer("total").notNull(),
  },
  (t) => [
    primaryKey({ columns: [t.saleId, t.line] }),
    index("sale_items_product_idx").on(t.storeId, t.productId),
    // The pairs below make it impossible to mix the data of two shops.
    foreignKey({
      columns: [t.storeId, t.saleId],
      foreignColumns: [sales.storeId, sales.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.storeId, t.productId],
      foreignColumns: [storeProducts.storeId, storeProducts.productId],
    }).onDelete("restrict"),
    check("sale_items_quantity", sql`${t.quantity} > 0`),
    check("sale_items_price", sql`${t.unitPrice} > 0 and ${t.total} >= 0`),
  ],
);

/* ---------- Restocking ---------- */

export const restockOrders = pgTable(
  "restock_orders",
  {
    id: id(),
    number: integer("number")
      .notNull()
      .unique()
      .generatedAlwaysAsIdentity({ startWith: 1001 }),
    storeId: uuid("store_id")
      .notNull()
      .references(() => stores.id, { onDelete: "restrict" }),
    status: restockStatus("status").notNull().default("open"),
    createdAt: createdAt(),
    confirmedAt: instant("confirmed_at"),
    shippedAt: instant("shipped_at"),
    receivedAt: instant("received_at"),
  },
  (t) => [
    unique("restock_orders_store_key").on(t.storeId, t.id),
    // New shortages join the open request until the supplier confirms it.
    uniqueIndex("restock_orders_one_open")
      .on(t.storeId)
      .where(sql`${t.status} = 'open'`),
    index("restock_orders_status_idx").on(t.status, t.createdAt),
  ],
);

export const restockItems = pgTable(
  "restock_items",
  {
    orderId: uuid("order_id").notNull(),
    storeId: uuid("store_id").notNull(),
    productId: uuid("product_id").notNull(),
    requested: quantity("requested").notNull(),
    /** What the supplier can send; 0 means not available. */
    confirmed: quantity("confirmed"),
    /** What the shop counted on arrival. */
    received: quantity("received"),
  },
  (t) => [
    primaryKey({ columns: [t.orderId, t.productId] }),
    index("restock_items_product_idx").on(t.storeId, t.productId),
    foreignKey({
      columns: [t.storeId, t.orderId],
      foreignColumns: [restockOrders.storeId, restockOrders.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.storeId, t.productId],
      foreignColumns: [storeProducts.storeId, storeProducts.productId],
    }).onDelete("restrict"),
    check("restock_items_requested", sql`${t.requested} > 0`),
    check("restock_items_confirmed", sql`${t.confirmed} >= 0`),
    check("restock_items_received", sql`${t.received} >= 0`),
  ],
);

/* ---------- Stock ledger ---------- */

/** Append-only: a trigger applies each row to store_products.stock. */
export const stockMovements = pgTable(
  "stock_movements",
  {
    id: id(),
    storeId: uuid("store_id").notNull(),
    productId: uuid("product_id").notNull(),
    delta: quantity("delta").notNull(),
    reason: stockReason("reason").notNull(),
    saleId: uuid("sale_id"),
    restockOrderId: uuid("restock_order_id"),
    createdAt: createdAt(),
  },
  (t) => [
    index("stock_movements_product_idx").on(
      t.storeId,
      t.productId,
      t.createdAt,
    ),
    foreignKey({
      columns: [t.storeId, t.productId],
      foreignColumns: [storeProducts.storeId, storeProducts.productId],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.storeId, t.saleId],
      foreignColumns: [sales.storeId, sales.id],
    }).onDelete("restrict"),
    foreignKey({
      columns: [t.storeId, t.restockOrderId],
      foreignColumns: [restockOrders.storeId, restockOrders.id],
    }).onDelete("restrict"),
    // A sale, its cancellation or a delivery moves each product only once.
    uniqueIndex("stock_movements_sale_key")
      .on(t.saleId, t.productId, t.reason)
      .where(sql`${t.saleId} is not null`),
    uniqueIndex("stock_movements_restock_key")
      .on(t.restockOrderId, t.productId)
      .where(sql`${t.restockOrderId} is not null`),
    check("stock_movements_delta", sql`${t.delta} <> 0`),
    check(
      "stock_movements_sale_reason",
      sql`(${t.reason} in ('sale', 'sale_void')) = (${t.saleId} is not null)`,
    ),
    check(
      "stock_movements_restock_reason",
      sql`(${t.reason} = 'restock') = (${t.restockOrderId} is not null)`,
    ),
  ],
);
