/**
 * Rebuilds data/catalog.csv from the Open Food Facts, Open Beauty Facts and Open
 * Products Facts exports. Keeps named products with a valid barcode that were
 * seen in Egypt or carry the Egyptian prefix 622. Downloads about 1.6 GB.
 */
import { writeFileSync } from "node:fs";
import { createInterface } from "node:readline";
import { Readable } from "node:stream";
import { createGunzip } from "node:zlib";
import { normalizeEan } from "../src/lib/ean";

const SOURCES = ["openfoodfacts", "openbeautyfacts", "openproductsfacts"];

const ENTITIES: Record<string, string> = {
  "&quot;": '"',
  "&amp;": "&",
  "&lt;": "<",
  "&gt;": ">",
};
const clean = (value = "") =>
  value
    .replace(/&(quot|amp|lt|gt);/g, (entity) => ENTITIES[entity])
    .replace(/\s+/g, " ")
    .trim();
const csv = (value: string) =>
  /[",]/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

async function read(source: string) {
  const response = await fetch(
    `https://openfoodfacts-ds.s3.eu-west-3.amazonaws.com/en.${source}.org.products.csv.gz`,
  );
  if (!response.ok || !response.body) {
    throw new Error(`${source}: HTTP ${response.status}`);
  }
  const lines = createInterface({
    input: Readable.fromWeb(
      response.body as Parameters<typeof Readable.fromWeb>[0],
    ).pipe(createGunzip()),
    crlfDelay: Infinity,
  });

  const rows = new Map<string, string>();
  let column: Record<string, number> | undefined;
  for await (const line of lines) {
    if (!column) {
      column = Object.fromEntries(line.split("\t").map((name, i) => [name, i]));
      continue;
    }
    if (!line.includes("en:egypt") && !line.startsWith("622")) continue;

    const cells = line.split("\t");
    const ean = normalizeEan(cells[column.code]);
    const name = clean(cells[column.product_name]);
    if (!ean || !/\p{L}{2}/u.test(name)) continue;
    // Shops print codes starting with 2 themselves; they mean nothing elsewhere.
    if (ean.length === 13 && ean.startsWith("2")) continue;
    if (
      !cells[column.countries_tags]?.includes("en:egypt") &&
      !(ean.length === 13 && ean.startsWith("622"))
    ) {
      continue;
    }
    const brand = clean(
      // Two of the exports only have the tag form, "al-doha".
      cells[column.brands] || cells[column.brands_en]?.replaceAll("-", " "),
    );
    const size = clean(cells[column.quantity]);
    rows.set(
      ean,
      [
        ean,
        name.slice(0, 120),
        /\p{L}/u.test(brand) ? brand.split(",")[0].trim().slice(0, 60) : "",
        /\d/.test(size) ? size.slice(0, 30) : "",
        source,
      ]
        .map(csv)
        .join(","),
    );
  }
  console.log(`${source}: ${rows.size} products`);
  return rows;
}

const parts = await Promise.all(SOURCES.map(read));
// The first source wins when a barcode appears twice.
const merged = new Map(parts.reverse().flatMap((rows) => [...rows]));
const sorted = [...merged].sort(([a], [b]) => (a < b ? -1 : 1));
writeFileSync(
  "data/catalog.csv",
  ["ean,name,brand,size,source", ...sorted.map(([, row]) => row), ""].join("\n"),
);
console.log(`${sorted.length} products written to data/catalog.csv`);
