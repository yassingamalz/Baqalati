import { redirect } from "next/navigation";
import { requireStore } from "@/lib/session";

export default async function Page() {
  await requireStore();
  redirect("/pos");
}
