/** Gives an existing account access to every shop's restock requests. */
import { drizzle } from "drizzle-orm/node-postgres";
import { eq } from "drizzle-orm";
import { users } from "../src/db/schema";
import { normalizePhone, phoneToEmail } from "../src/lib/phone";

const phone = normalizePhone(process.argv[2] ?? "");
if (!phone) {
  console.error("Usage: npm run supplier:grant -- 01012345678");
  process.exit(1);
}
const db = drizzle(process.env.DATABASE_URL!);
const updated = await db
  .update(users)
  .set({ role: "supplier" })
  .where(eq(users.email, phoneToEmail(phone)))
  .returning({ name: users.name });
await db.$client.end();
if (updated.length === 0) {
  console.error(`No account for ${phone}: sign up in the app first.`);
  process.exit(1);
}
console.log(`${updated[0].name} is now a supplier.`);
