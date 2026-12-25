"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { db } from "@/db";
import { voidSale } from "@/lib/sales";
import { requireStore } from "@/lib/session";

export async function cancelSale(saleId: string) {
  const { store } = await requireStore();
  await voidSale(db, store.id, z.uuid().parse(saleId));
  revalidatePath("/sales");
}
