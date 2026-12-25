"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { normalizeEan } from "@/lib/ean";
import type { Dictionary } from "@/lib/i18n";
import { getI18n } from "@/lib/i18n-server";
import { parseMoney, parseQuantity } from "@/lib/number";
import {
  addProduct,
  findInCatalog,
  getProduct,
  removeProduct,
  updateProduct,
  type ProductTerms,
} from "@/lib/products";
import { requireStore } from "@/lib/session";

const text = (form: FormData, name: string) =>
  String(form.get(name) ?? "").trim();

/** Reads the fields shared by the "new" and "edit" forms, or says what is wrong. */
function readTerms(form: FormData, t: Dictionary): ProductTerms | string {
  const name = text(form, "name").slice(0, 120);
  const price = parseMoney(text(form, "price"));
  // An untouched negative count (offline sales) must survive an edit.
  const rawStock = text(form, "stock");
  const count = parseQuantity(rawStock.replace(/^-/, ""));
  const cost = text(form, "cost") ? parseMoney(text(form, "cost")) : undefined;
  const point = text(form, "reorderPoint");
  const amount = text(form, "reorderQuantity");
  const reorderPoint = point ? parseQuantity(point) : undefined;
  const reorderQuantity = amount ? parseQuantity(amount) : undefined;

  if (!name) return t.required;
  if ((point === "") !== (amount === "")) return t.reorderBoth;
  if (
    !price ||
    count === null ||
    cost === null ||
    reorderPoint === null ||
    reorderQuantity === null ||
    reorderQuantity === 0
  ) {
    return t.invalidNumber;
  }
  return {
    name,
    price,
    stock: rawStock.startsWith("-") ? -count : count,
    cost: cost ?? null,
    reorderPoint: reorderPoint ?? null,
    reorderQuantity: reorderQuantity ?? null,
  };
}

export type Lookup =
  | { state: "invalid" }
  | { state: "sold" }
  | { state: "new"; ean: string }
  | {
      state: "catalog";
      ean: string;
      name: string;
      soldBy: "piece" | "kg";
    };

export async function lookUp(code: string): Promise<Lookup> {
  const { store } = await requireStore();
  const ean = normalizeEan(code);
  if (!ean) return { state: "invalid" };
  const found = await findInCatalog(db, ean);
  if (!found) return { state: "new", ean };
  if (await getProduct(db, store.id, found.id)) return { state: "sold" };
  const { name, brand, size, soldBy } = found;
  return {
    state: "catalog",
    ean,
    soldBy,
    // Catalog names are short: "Penne" alone does not say which one.
    name: [name, brand, size]
      .filter((part, i) => part && (i === 0 || !name.toLowerCase().includes(part.toLowerCase())))
      .join(" "),
  };
}

export async function createProduct(_: string | null, form: FormData) {
  const { store } = await requireStore();
  const { t } = await getI18n();
  const terms = readTerms(form, t);
  if (typeof terms === "string") return terms;

  const code = text(form, "ean");
  const ean = code ? normalizeEan(code) : null;
  if (code && !ean) return t.invalidCode;
  const soldBy = form.get("soldBy") === "kg" ? "kg" : "piece";
  if (!(await addProduct(db, store.id, { ...terms, ean, soldBy }))) {
    return t.alreadySold;
  }
  redirect("/stock");
}

export async function saveProduct(
  productId: string,
  _: string | null,
  form: FormData,
) {
  const { store } = await requireStore();
  const { t } = await getI18n();
  const id = z.uuid().parse(productId);
  const terms = readTerms(form, t);
  if (typeof terms === "string") return terms;
  if (!(await updateProduct(db, store.id, id, terms))) return t.somethingWrong;
  redirect("/stock");
}

export async function deleteProduct(productId: string) {
  const { store } = await requireStore();
  await removeProduct(db, store.id, z.uuid().parse(productId));
  redirect("/stock");
}
