import type { Metadata } from "next";
import Link from "next/link";
import { z } from "zod";
import { Icon } from "@/components/icon";
import { StoreShell } from "@/components/store-shell";
import { db } from "@/db";
import { getI18n } from "@/lib/i18n-server";
import { getSalesOfDay } from "@/lib/sales";
import { requireStore } from "@/lib/session";
import { cancelSale } from "./actions";

export async function generateMetadata(): Promise<Metadata> {
  return { title: (await getI18n()).t.sales };
}

const cairoDay = new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Cairo" });

function shiftDay(day: string, by: number) {
  const date = new Date(`${day}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + by);
  return date.toISOString().slice(0, 10);
}

export default async function Page({ searchParams }: PageProps<"/sales">) {
  const { store } = await requireStore();
  const { t, format } = await getI18n();
  const today = cairoDay.format();
  const asked = z.iso.date().safeParse((await searchParams).day);
  const day = asked.success && asked.data < today ? asked.data : today;
  const report = await getSalesOfDay(db, store.id, day);
  const arrow = "grid size-12 place-items-center rounded-xl text-brand";

  return (
    <StoreShell>
      <main className="mx-auto max-w-xl px-4 pb-10">
        <div className="flex items-center justify-between">
          <Link
            href={`/sales?day=${shiftDay(day, -1)}`}
            aria-label={t.previousDay}
            className={arrow}
          >
            <Icon name="back" className="size-6 rtl:-scale-x-100" />
          </Link>
          <h1 className="font-semibold">
            {day === today ? t.today : format.day(new Date(`${day}T12:00:00Z`))}
          </h1>
          {day === today ? (
            <span className="size-12" />
          ) : (
            <Link
              href={`/sales?day=${shiftDay(day, 1)}`}
              aria-label={t.nextDay}
              className={arrow}
            >
              <Icon name="forward" className="size-6 rtl:-scale-x-100" />
            </Link>
          )}
        </div>

        <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-3 rounded-xl bg-ink p-5 text-white">
          <div className="col-span-2">
            <dt className="text-sm text-white/75">{t.takings}</dt>
            <dd className="text-4xl font-semibold tabular-nums">
              {format.money(report.total)}
            </dd>
          </div>
          <div>
            <dt className="text-sm text-white/75">{t.salesCount}</dt>
            <dd className="text-lg font-medium">{format.number(report.count)}</dd>
          </div>
          {report.margin !== null && (
            <div>
              <dt className="text-sm text-white/75">{t.margin}</dt>
              <dd className="text-lg font-medium">
                {format.money(report.margin)}
              </dd>
            </div>
          )}
        </dl>

        {report.sales.length === 0 ? (
          <p className="py-14 text-center text-muted">{t.noSales}</p>
        ) : (
          <ul className="panel mt-3 divide-y divide-line">
            {report.sales.map((sale) => (
              <li key={sale.id}>
                <details>
                  <summary className="flex min-h-14 items-center justify-between gap-3 px-4">
                    <span>{format.time(sale.soldAt)}</span>
                    {sale.voidedAt && (
                      <span className="text-sm text-danger">{t.voided}</span>
                    )}
                    <span
                      className={`font-medium tabular-nums ${sale.voidedAt ? "text-muted line-through" : ""}`}
                    >
                      {format.money(sale.total)}
                    </span>
                  </summary>
                  <div className="px-4 pb-3">
                    <ul className="text-sm">
                      {sale.items.map((item, i) => (
                        <li key={i} className="flex justify-between gap-3 py-1">
                          <span>
                            <bdi>{item.name}</bdi> × {format.number(item.quantity)}
                            {item.soldBy === "kg" && ` ${t.kgShort}`}
                          </span>
                          <span className="tabular-nums">
                            {format.money(item.total)}
                          </span>
                        </li>
                      ))}
                    </ul>
                    {!sale.voidedAt && (
                      <form action={cancelSale.bind(null, sale.id)}>
                        <button className="min-h-11 text-sm text-danger">
                          {t.voidSale}
                        </button>
                      </form>
                    )}
                  </div>
                </details>
              </li>
            ))}
          </ul>
        )}
      </main>
    </StoreShell>
  );
}
