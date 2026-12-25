"use client";

import Link from "next/link";
import { useState } from "react";
import { toLatinDigits } from "@/lib/number";
import type { StoreProduct } from "@/lib/products";
import { useI18n } from "./i18n-provider";

const isLow = (p: StoreProduct) =>
  p.stock <= 0 || (p.reorderPoint !== null && p.stock <= p.reorderPoint);

export function StockList({ products }: { products: StoreProduct[] }) {
  const { t, format } = useI18n();
  const [query, setQuery] = useState("");
  const search = toLatinDigits(query).trim().toLowerCase();
  const shown = products
    .filter(
      (p) => p.name.toLowerCase().includes(search) || p.ean?.includes(search),
    )
    // What needs attention comes first; names are already in order.
    .sort((a, b) => Number(isLow(b)) - Number(isLow(a)));

  return (
    <>
      <input
        type="search"
        className="field"
        aria-label={t.searchOrCode}
        placeholder={t.searchOrCode}
        value={query}
        onChange={(event) => setQuery(event.target.value)}
      />
      {shown.length === 0 ? (
        <p className="py-10 text-center text-muted">{t.noMatch}</p>
      ) : (
        <ul className="panel mt-3 divide-y divide-line">
          {shown.map((product) => (
            <li key={product.id}>
              <Link
                href={`/stock/${product.id}`}
                prefetch={false}
                className="flex items-center justify-between gap-3 p-3.5 active:bg-tint"
              >
                <div className="min-w-0">
                  <p className="truncate font-medium">
                    <bdi>{product.name}</bdi>
                  </p>
                  <p className="text-sm text-muted">
                    {format.money(product.price)}
                  </p>
                </div>
                <div className="shrink-0 text-end">
                  <p className="text-lg font-medium tabular-nums">
                    <bdi>{format.number(product.stock)}</bdi>
                    {product.soldBy === "kg" && (
                      <span className="text-sm"> {t.kgShort}</span>
                    )}
                  </p>
                  {isLow(product) && (
                    <p className="rounded bg-warn-tint px-1.5 text-xs text-warn">
                      {t.lowStock}
                    </p>
                  )}
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </>
  );
}
