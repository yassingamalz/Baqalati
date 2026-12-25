"use client";

import { useEffect, useEffectEvent, useState, useTransition } from "react";
import { createProduct, lookUp, type Lookup } from "@/app/stock/actions";
import { toLatinDigits } from "@/lib/number";
import { ActionForm } from "./action-form";
import { useI18n } from "./i18n-provider";
import { ProductFields } from "./product-fields";
import { Scanner } from "./scanner";

type Choice = Exclude<Lookup, { state: "invalid" | "sold" }> | { state: "loose" };

export function NewProduct({ ean }: { ean?: string }) {
  const { t } = useI18n();
  const [choice, setChoice] = useState<Choice | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [soldBy, setSoldBy] = useState<"piece" | "kg">("piece");
  const [pending, startTransition] = useTransition();

  const find = (code: string) =>
    startTransition(async () => {
      setError(null);
      const result = await lookUp(toLatinDigits(code)).catch(() => null);
      if (!result) setError(t.somethingWrong);
      else if (result.state === "invalid") setError(t.invalidCode);
      else if (result.state === "sold") setError(t.alreadySold);
      else {
        setChoice(result);
        setSoldBy(result.state === "catalog" ? result.soldBy : "piece");
      }
    });

  const findInitial = useEffectEvent(() => {
    if (ean) find(ean);
  });
  useEffect(() => findInitial(), []);

  if (!choice) {
    return (
      <div className="grid gap-3">
        <Scanner onScan={find} />
        <form
          className="flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            find(String(new FormData(event.currentTarget).get("code")));
          }}
        >
          <input
            name="code"
            required
            inputMode="numeric"
            autoComplete="off"
            aria-label={t.barcode}
            placeholder={t.barcode}
            className="field"
          />
          <button className="btn" disabled={pending}>
            {t.add}
          </button>
        </form>
        {error && (
          <p role="alert" className="text-danger">
            {error}
          </p>
        )}
        <button
          type="button"
          className="btn-quiet"
          onClick={() => setChoice({ state: "loose" })}
        >
          {t.withoutBarcode}
        </button>
      </div>
    );
  }

  return (
    <ActionForm action={createProduct} submit={t.save} className="grid gap-4">
      {choice.state !== "loose" && (
        <div
          className={`rounded-xl p-4 ${choice.state === "catalog" ? "bg-ok-tint text-ok" : "bg-warn-tint text-warn"}`}
        >
          <p className="font-medium">
            {choice.state === "catalog" ? t.foundInCatalog : t.notInCatalog}
          </p>
          <p dir="ltr" className="text-sm rtl:text-right">
            {choice.ean}
          </p>
          <input type="hidden" name="ean" value={choice.ean} />
        </div>
      )}
      {choice.state === "catalog" ? (
        <input type="hidden" name="soldBy" value={soldBy} />
      ) : (
        <fieldset className="flex gap-2">
          <legend className="mb-1">{t.soldByLabel}</legend>
          {(["piece", "kg"] as const).map((unit) => (
            <label
              key={unit}
              className="btn-quiet flex-1 has-checked:border-brand has-checked:bg-tint has-checked:text-brand has-focus-visible:outline-3"
            >
              <input
                type="radio"
                name="soldBy"
                value={unit}
                checked={soldBy === unit}
                onChange={() => setSoldBy(unit)}
                className="sr-only"
              />
              {t[unit]}
            </label>
          ))}
        </fieldset>
      )}
      <ProductFields
        t={t}
        soldBy={soldBy}
        name={choice.state === "catalog" ? choice.name : undefined}
      />
    </ActionForm>
  );
}
