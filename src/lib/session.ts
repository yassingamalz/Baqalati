import { eq } from "drizzle-orm";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";
import { db } from "@/db";
import { storeMembers, stores } from "@/db/schema";
import { auth } from "./auth";

export const getSession = cache(async () => {
  const session = await auth.api.getSession({ headers: await headers() });
  if (!session) return null;
  const [store] = await db
    .select({ id: stores.id, name: stores.name })
    .from(storeMembers)
    .innerJoin(stores, eq(stores.id, storeMembers.storeId))
    .where(eq(storeMembers.userId, session.user.id));
  return { user: session.user, store: store ?? null };
});

export async function requireUser() {
  return (await getSession()) ?? redirect("/login");
}

/** The shop always comes from the session, never from the request. */
export async function requireStore() {
  const { user, store } = await requireUser();
  if (store) return { user, store };
  redirect(user.role === "supplier" ? "/supplier" : "/setup");
}

export async function requireSupplier() {
  const { user } = await requireUser();
  if (user.role !== "supplier") redirect("/");
  return user;
}
