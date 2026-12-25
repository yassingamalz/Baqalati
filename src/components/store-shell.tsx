import { requireStore } from "@/lib/session";
import { Shell } from "./shell";

/** Frame of every shop page. Pages must still call requireStore themselves. */
export async function StoreShell({ children }: { children: React.ReactNode }) {
  const { user, store } = await requireStore();
  return (
    <Shell
      title={store.name}
      storeId={store.id}
      supplier={user.role === "supplier"}
    >
      {children}
    </Shell>
  );
}
