/** Loads data/catalog.csv into the shared catalog. Safe to run again. */
import { readFileSync } from "node:fs";
import { drizzle } from "drizzle-orm/node-postgres";
import { eq, sql } from "drizzle-orm";
import { products } from "../src/db/schema";

const parseLine = (line: string) =>
  [...line.matchAll(/(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g)].map(
    ([, quoted, plain]) => quoted?.replaceAll('""', '"') ?? plain,
  );

const [, ...lines] = readFileSync("data/catalog.csv", "utf8").trim().split("\n");
const rows = lines.map((line) => {
  const [ean, name, brand, size, source] = parseLine(line);
  return {
    ean,
    name,
    brand: brand || null,
    size: size || null,
    source: source as typeof products.$inferInsert.source,
  };
});

const db = drizzle(process.env.DATABASE_URL!);
for (let i = 0; i < rows.length; i += 1000) {
  await db
    .insert(products)
    .values(rows.slice(i, i + 1000))
    .onConflictDoUpdate({
      target: products.ean,
      set: {
        name: sql`excluded.name`,
        brand: sql`excluded.brand`,
        size: sql`excluded.size`,
        updatedAt: sql`now()`,
      },
      // Names typed by shopkeepers are better than imported ones.
      setWhere: sql`${products.source} <> 'store'`,
    });
}
const own = await db.$count(products, eq(products.source, "store"));
await db.$client.end();
console.log(`${rows.length} catalog products loaded; ${own} added by shops kept.`);
