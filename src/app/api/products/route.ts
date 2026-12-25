import { db } from "@/db";
import { listProducts } from "@/lib/products";
import { getSession } from "@/lib/session";

/** The price list each phone keeps, so that the till works offline. */
export async function GET() {
  const session = await getSession();
  if (!session?.store) return Response.json(null, { status: 401 });
  const products = await listProducts(db, session.store.id);
  return Response.json(
    products.map(({ id, ean, name, size, soldBy, price }) => ({
      id,
      ean,
      name,
      size,
      soldBy,
      price,
    })),
  );
}
