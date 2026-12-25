import type { Metadata } from "next";
import { StoreShell } from "@/components/store-shell";
import { Till } from "@/components/till";
import { getI18n } from "@/lib/i18n-server";
import { requireStore } from "@/lib/session";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.till };
}

export default async function Page() {
  const { store } = await requireStore();
  return (
    <StoreShell>
      <main>
        <Till storeId={store.id} />
      </main>
    </StoreShell>
  );
}
