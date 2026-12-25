"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { getI18n } from "@/lib/i18n-server";
import { parseQuantity } from "@/lib/number";
import { confirmRestock, receiveRestock, shipRestock } from "@/lib/restock";
import { requireStore, requireSupplier } from "@/lib/session";

/** One field per product, named with its id. Null if any is not a quantity. */
function readQuantities(form: FormData) {
  const quantities: Record<string, number> = {};
  for (const [productId, value] of form) {
    if (!z.uuid().safeParse(productId).success) continue;
    const quantity = parseQuantity(String(value));
    if (quantity === null) return null;
    quantities[productId] = quantity;
  }
  return quantities;
}

export async function receive(orderId: string, _: string | null, form: FormData) {
  const { store } = await requireStore();
  const { t } = await getI18n();
  const quantities = readQuantities(form);
  if (!quantities) return t.invalidNumber;
  const id = z.uuid().parse(orderId);
  // Already handled in another tab: the refreshed page shows how it ended.
  await receiveRestock(db, store.id, id, quantities);
  revalidatePath("/restock");
  return null;
}

export async function confirm(orderId: string, _: string | null, form: FormData) {
  await requireSupplier();
  const { t } = await getI18n();
  const quantities = readQuantities(form);
  if (!quantities) return t.invalidNumber;
  await confirmRestock(db, z.uuid().parse(orderId), quantities);
  revalidatePath("/supplier");
  return null;
}

export async function ship(orderId: string) {
  await requireSupplier();
  await shipRestock(db, z.uuid().parse(orderId));
  revalidatePath("/supplier");
  return null;
}
