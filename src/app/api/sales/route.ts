import { z } from "zod";
import { db } from "@/db";
import { recordSale, saleSchema } from "@/lib/sales";
import { getSession } from "@/lib/session";

const batchSchema = z.array(z.unknown()).max(50);

/** Receives sales made on the phone and says, one by one, which were stored. */
export async function POST(request: Request) {
  const session = await getSession();
  if (!session?.store) return Response.json(null, { status: 401 });
  const batch = batchSchema.safeParse(await request.json().catch(() => null));
  if (!batch.success) return Response.json(null, { status: 400 });

  const stored: boolean[] = [];
  for (const item of batch.data) {
    const sale = saleSchema.safeParse(item);
    stored.push(
      sale.success &&
        sale.data.storeId === session.store.id &&
        (await recordSale(db, session.store.id, session.user.id, sale.data)),
    );
  }
  return Response.json(stored);
}
