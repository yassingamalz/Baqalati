import { redirect } from "next/navigation";
import { ActionForm } from "@/components/action-form";
import { getI18n } from "@/lib/i18n-server";
import { requireUser } from "@/lib/session";
import { createStore } from "./actions";

export default async function Page() {
  const { store } = await requireUser();
  if (store) redirect("/pos");
  const { t } = await getI18n();
  return (
    <main className="mx-auto max-w-md px-5 py-12">
      <h1 className="text-2xl font-semibold">{t.setupTitle}</h1>
      <ActionForm
        action={createStore}
        submit={t.createStore}
        className="mt-6 grid gap-4"
      >
        <label>
          {t.storeName}
          <input name="name" required maxLength={80} className="field mt-1" />
        </label>
        <label>
          {t.phone}
          <input
            name="phone"
            type="tel"
            required
            dir="ltr"
            className="field mt-1 rtl:text-right"
          />
        </label>
        <label>
          {t.address}
          <input name="address" required maxLength={200} className="field mt-1" />
        </label>
      </ActionForm>
    </main>
  );
}
