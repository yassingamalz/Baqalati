import type { Dictionary } from "@/lib/i18n";
import type { StoreProduct } from "@/lib/products";

const pounds = (piastres?: number | null) =>
  piastres == null ? undefined : String(piastres / 100);

/** Fields shared by the "new" and "edit" product forms. */
export function ProductFields({
  t,
  name,
  soldBy,
  product,
}: {
  t: Dictionary;
  name?: string;
  soldBy: "piece" | "kg";
  product?: StoreProduct;
}) {
  const field = (
    key: keyof FormValues,
    label: string,
    value: string | number | null | undefined,
    required = false,
  ) => (
    <label className="flex flex-col justify-end">
      {label}
      <input
        name={key}
        required={required}
        inputMode="decimal"
        autoComplete="off"
        defaultValue={value ?? ""}
        className="field mt-1"
      />
    </label>
  );
  return (
    <>
      <label>
        {t.productName}
        <input
          name="name"
          required
          maxLength={120}
          dir="auto"
          defaultValue={name}
          className="field mt-1"
        />
      </label>
      <div className="grid grid-cols-2 gap-3">
        {field("price", t.price, pounds(product?.price), true)}
        {field("cost", t.cost, pounds(product?.cost))}
      </div>
      {field(
        "stock",
        soldBy === "kg" ? `${t.quantityInStock} (${t.kgShort})` : t.quantityInStock,
        product?.stock,
        true,
      )}
      <fieldset className="grid gap-2 rounded-xl bg-tint p-4">
        <legend className="float-start mb-1 font-medium">{t.reorderTitle}</legend>
        <p className="text-sm text-muted">{t.reorderHelp}</p>
        <div className="grid grid-cols-2 gap-3">
          {field("reorderPoint", t.reorderPoint, product?.reorderPoint)}
          {field("reorderQuantity", t.reorderQuantity, product?.reorderQuantity)}
        </div>
      </fieldset>
    </>
  );
}

type FormValues = Record<
  "price" | "cost" | "stock" | "reorderPoint" | "reorderQuantity",
  string
>;
