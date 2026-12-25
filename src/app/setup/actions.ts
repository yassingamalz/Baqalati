"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/db";
import { storeMembers, stores } from "@/db/schema";
import { getI18n } from "@/lib/i18n-server";
import { normalizePhone } from "@/lib/phone";
import { requireUser } from "@/lib/session";

const schema = z.object({
  name: z.string().trim().min(1).max(80),
  address: z.string().trim().min(1).max(200),
  phone: z.string(),
});

export async function createStore(_: string | null, form: FormData) {
  const { user, store } = await requireUser();
  if (store) redirect("/pos");
  const { t } = await getI18n();
  const input = schema.safeParse(Object.fromEntries(form));
  if (!input.success) return t.required;
  const phone = normalizePhone(input.data.phone);
  if (!phone) return t.invalidPhone;

  await db.transaction(async (tx) => {
    const [created] = await tx
      .insert(stores)
      .values({ ...input.data, phone })
      .returning({ id: stores.id });
    // The primary key on the user stops a double tap from making two shops.
    await tx
      .insert(storeMembers)
      .values({ userId: user.id, storeId: created.id });
  });
  redirect("/stock");
}
