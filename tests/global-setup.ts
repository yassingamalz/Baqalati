import { drizzle } from "drizzle-orm/node-postgres";
import { migrate } from "drizzle-orm/node-postgres/migrator";
import { sql } from "drizzle-orm";

export const TEST_DATABASE_URL =
  process.env.TEST_DATABASE_URL ??
  "postgres://baqalati:baqalati@localhost:5432/baqalati_test";

export default async function setup() {
  if (!new URL(TEST_DATABASE_URL).pathname.endsWith("_test")) {
    throw new Error("Tests erase the database: its name must end in _test.");
  }
  const db = drizzle(TEST_DATABASE_URL);
  await db.execute(sql`drop schema if exists public cascade`);
  await db.execute(sql`drop schema if exists drizzle cascade`);
  await db.execute(sql`create schema public`);
  await migrate(db, { migrationsFolder: "drizzle" });
  await db.$client.end();
}
