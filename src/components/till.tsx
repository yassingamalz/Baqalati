"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { normalizeEan } from "@/lib/ean";
import {
  lineTotal,
  parseMoney,
  parseQuantity,
  toLatinDigits,
} from "@/lib/number";
import {
  loadTill,
  queueSale,
  refreshProducts,
  saveTicket,
  sync,
  type SyncState,
  type TicketLine,
  type TillProduct,
} from "@/lib/offline";
import { useI18n } from "./i18n-provider";
import { Icon } from "./icon";
import { Scanner } from "./scanner";

const NOTES = [50, 100, 200].map((pounds) => pounds * 100);
const MAX_RESULTS = 8;

type Prompt =
  | { kind: "weight"; product: TillProduct }
  | { kind: "amount" }
  | { kind: "pay" }
  | { kind: "done"; total: number; change: number | null };

export function Till({ storeId }: { storeId: string }) {
  const { t, format } = useI18n();
  const [products, setProducts] = useState<TillProduct[]>([]);
  const [ticket, setTicket] = useState<TicketLine[] | null>(null);
  const [query, setQuery] = useState("");
  const [unknown, setUnknown] = useState<string | null>(null);
  const [prompt, setPrompt] = useState<Prompt | null>(null);
  const [state, setState] = useState<SyncState | null>(null);

  useEffect(() => {
    let current = true;
    async function refresh() {
      const result = await sync(storeId);
      const fresh = await refreshProducts(storeId);
      if (!current) return;
      setState(result);
      if (fresh) setProducts(fresh);
    }
    loadTill(storeId).then((saved) => {
      if (!current) return;
      setProducts(saved.products);
      setTicket(saved.ticket);
      refresh();
    });
    registerWorker();
    // "online" can be missed while the phone sleeps, so also check regularly.
    const timer = setInterval(refresh, 60_000);
    window.addEventListener("online", refresh);
    return () => {
      current = false;
      clearInterval(timer);
      window.removeEventListener("online", refresh);
    };
  }, [storeId]);

  // A phone call or a dead battery must not lose a half-made ticket.
  useEffect(() => {
    if (ticket) saveTicket(storeId, ticket);
  }, [storeId, ticket]);

  const lines = ticket ?? [];
  const total = lines.reduce(
    (sum, line) => sum + lineTotal(line.unitPrice, line.quantity),
    0,
  );

  function addLine(product: TillProduct, quantity: number) {
    setUnknown(null);
    setQuery("");
    setTicket((current) => {
      const all = current ?? [];
      const same = all.find(
        (line) =>
          product.soldBy === "piece" &&
          line.productId === product.id &&
          line.unitPrice === product.price,
      );
      const line: TicketLine = same
        ? { ...same, quantity: same.quantity + quantity }
        : {
            key: crypto.randomUUID(),
            productId: product.id,
            name: product.name,
            soldBy: product.soldBy,
            quantity,
            unitPrice: product.price,
          };
      return [line, ...all.filter((other) => other !== same)];
    });
  }

  function pick(product: TillProduct) {
    if (product.soldBy === "kg") setPrompt({ kind: "weight", product });
    else addLine(product, 1);
  }

  function scan(ean: string) {
    if (prompt) return;
    const product = products.find((p) => p.ean === ean);
    if (product) pick(product);
    else setUnknown(ean);
  }

  const changeQuantity = (key: string, by: number) =>
    setTicket((current) =>
      (current ?? [])
        .map((line) =>
          line.key === key ? { ...line, quantity: line.quantity + by } : line,
        )
        .filter((line) => line.quantity > 0),
    );
  const removeLine = (key: string) =>
    setTicket((current) => (current ?? []).filter((line) => line.key !== key));

  async function pay(cashReceived: number | null) {
    await queueSale({
      id: crypto.randomUUID(),
      storeId,
      soldAt: new Date().toISOString(),
      cashReceived,
      // Oldest first, as the customer handed them over.
      items: lines
        .map(({ productId, name, quantity, unitPrice }) => ({
          productId,
          name,
          quantity,
          unitPrice,
        }))
        .reverse(),
    });
    setTicket([]);
    setPrompt({
      kind: "done",
      total,
      change: cashReceived === null ? null : cashReceived - total,
    });
    setState(await sync(storeId));
  }

  const search = toLatinDigits(query).trim().toLowerCase();
  const results = search
    ? products
        .filter(
          (p) => p.name.toLowerCase().includes(search) || p.ean === search,
        )
        .slice(0, MAX_RESULTS)
    : [];
  const loose = products.filter((p) => !p.ean);

  return (
    <div className="mx-auto max-w-xl px-4 pb-36">
      <SyncNotice state={state} />
      <Scanner onScan={scan} />

      {/* A USB or Bluetooth scanner types the code here and presses Enter. */}
      <form
        className="mt-3"
        onSubmit={(event) => {
          event.preventDefault();
          const ean = normalizeEan(search);
          if (ean) {
            setQuery("");
            scan(ean);
          } else if (results.length === 1) pick(results[0]);
        }}
      >
        <input
          className="field"
          type="search"
          enterKeyHint="go"
          autoComplete="off"
          aria-label={t.searchOrCode}
          placeholder={t.searchOrCode}
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
      </form>
      {search && !/^\d+$/.test(search) && results.length === 0 && (
        <p className="mt-2 text-sm text-muted">{t.noMatch}</p>
      )}
      {results.length > 0 && (
        <ul className="panel mt-2 divide-y divide-line">
          {results.map((product) => (
            <li key={product.id}>
              <button
                type="button"
                className="flex min-h-12 w-full items-center justify-between gap-3 px-3.5 text-start active:bg-tint"
                onClick={() => pick(product)}
              >
                <span dir="auto">
                  {product.name}{" "}
                  <span className="text-sm text-muted">{product.size}</span>
                </span>
                <span className="shrink-0">{format.money(product.price)}</span>
              </button>
            </li>
          ))}
        </ul>
      )}

      {unknown && (
        <div role="alert" className="mt-3 rounded-xl bg-warn-tint p-4 text-warn">
          <p className="font-medium">{t.unknownCode}</p>
          <p dir="ltr" className="text-sm rtl:text-right">
            {unknown}
          </p>
          <div className="mt-3 flex gap-2">
            <Link href={`/stock/new?ean=${unknown}`} className="btn">
              {t.addToStore}
            </Link>
            <button
              type="button"
              className="btn-quiet"
              onClick={() => setUnknown(null)}
            >
              {t.ignore}
            </button>
          </div>
        </div>
      )}

      <div className="-mx-4 mt-3 flex gap-2 overflow-x-auto px-4 pb-1">
        <button
          type="button"
          className="btn-quiet shrink-0 px-4"
          onClick={() => setPrompt({ kind: "amount" })}
        >
          <Icon name="plus" className="size-4" />
          {t.freeAmount}
        </button>
        {loose.map((product) => (
          <button
            key={product.id}
            type="button"
            className="btn-quiet shrink-0 px-4"
            onClick={() => pick(product)}
          >
            {product.name}
          </button>
        ))}
      </div>

      {ticket &&
        (lines.length === 0 ? (
          <p className="py-14 text-center text-muted">{t.emptyTicket}</p>
        ) : (
          <>
            <ul className="panel mt-3 divide-y divide-line">
              {lines.map((line) => (
                <li key={line.key} className="flex items-center gap-3 p-3">
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-medium">
                    <bdi>{line.name}</bdi>
                  </p>
                    <p className="text-sm text-muted">
                      {line.soldBy === "kg"
                        ? `${format.number(line.quantity)} ${t.kgShort} × ${format.money(line.unitPrice)}`
                        : format.money(line.unitPrice)}
                    </p>
                  </div>
                  {line.soldBy === "piece" && line.productId ? (
                    <div className="flex items-center">
                      <button
                        type="button"
                        aria-label={`${t.decrease}: ${line.name}`}
                        className="grid size-11 place-items-center rounded-lg bg-tint text-brand"
                        onClick={() => changeQuantity(line.key, -1)}
                      >
                        <Icon name="minus" className="size-5" />
                      </button>
                      <span className="w-9 text-center text-lg font-medium tabular-nums">
                        {line.quantity}
                      </span>
                      <button
                        type="button"
                        aria-label={`${t.increase}: ${line.name}`}
                        className="grid size-11 place-items-center rounded-lg bg-tint text-brand"
                        onClick={() => changeQuantity(line.key, 1)}
                      >
                        <Icon name="plus" className="size-5" />
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      aria-label={`${t.cancel}: ${line.name}`}
                      className="grid size-11 place-items-center rounded-lg text-muted"
                      onClick={() => removeLine(line.key)}
                    >
                      <Icon name="close" className="size-5" />
                    </button>
                  )}
                  <p className="w-20 shrink-0 text-end font-medium tabular-nums">
                    {format.money(lineTotal(line.unitPrice, line.quantity))}
                  </p>
                </li>
              ))}
            </ul>
            <button
              type="button"
              className="mt-2 min-h-11 px-2 text-sm text-danger"
              onClick={() => setTicket([])}
            >
              {t.clearTicket}
            </button>
          </>
        ))}

      <div className="fixed inset-x-0 bottom-0 bg-ink text-white">
        <div className="mx-auto flex max-w-xl items-center justify-between gap-4 px-4 pt-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
          <div>
            <p className="text-sm text-white/75">{t.total}</p>
            <p
              data-testid="total"
              aria-live="polite"
              className="text-3xl font-semibold tabular-nums"
            >
              {format.money(total)}
            </p>
          </div>
          <button
            type="button"
            className="btn min-h-14 px-8 text-lg"
            disabled={total === 0}
            onClick={() => setPrompt({ kind: "pay" })}
          >
            {t.collect}
          </button>
        </div>
      </div>

      {prompt && (
        <Sheet onClose={() => setPrompt(null)}>
          {prompt.kind === "weight" && (
            <NumberPrompt
              title={prompt.product.name}
              label={t.weight}
              parse={parseQuantity}
              onSubmit={(quantity) => {
                addLine(prompt.product, quantity);
                setPrompt(null);
              }}
            />
          )}
          {prompt.kind === "amount" && (
            <NumberPrompt
              title={t.freeAmount}
              label={t.amount}
              parse={parseMoney}
              onSubmit={(unitPrice) => {
                setTicket([
                  {
                    key: crypto.randomUUID(),
                    productId: null,
                    name: t.freeAmountName,
                    soldBy: "piece",
                    quantity: 1,
                    unitPrice,
                  },
                  ...lines,
                ]);
                setPrompt(null);
              }}
            />
          )}
          {prompt.kind === "pay" && <Payment total={total} onPay={pay} />}
          {prompt.kind === "done" && (
            <div className="text-center">
              <p className="text-lg font-medium text-ok">{t.saleDone}</p>
              <p className="mt-1 text-muted">
                {t.total} {format.money(prompt.total)}
              </p>
              {prompt.change !== null && (
                <>
                  <p className="mt-5">{t.change}</p>
                  <p className="text-5xl font-semibold tabular-nums">
                    {format.money(prompt.change)}
                  </p>
                </>
              )}
              <button
                type="button"
                autoFocus
                className="btn mt-6 w-full"
                onClick={() => setPrompt(null)}
              >
                {t.nextSale}
              </button>
            </div>
          )}
        </Sheet>
      )}
    </div>
  );
}

/** Saves this page and its files for the next time there is no connection. */
async function registerWorker() {
  if (!("serviceWorker" in navigator)) return;
  await navigator.serviceWorker.register("/sw.js");
  const { active } = await navigator.serviceWorker.ready;
  const files = performance
    .getEntriesByType("resource")
    .map((entry) => new URL(entry.name))
    .filter(
      (url) =>
        url.origin === location.origin &&
        url.pathname.startsWith("/_next/static/"),
    )
    .map((url) => url.href);
  active?.postMessage(["/pos", "/zxing_reader.wasm", ...files]);
  // Also downloads the reader's code, before the first scan needs it.
  const { prepareReader } = await import("@/lib/barcode-reader");
  await prepareReader().catch(() => undefined);
}

function SyncNotice({ state }: { state: SyncState | null }) {
  const { t, format } = useI18n();
  if (!state) return null;
  const { pending, rejected, problem } = state;
  if (!problem && !rejected) return null;
  return (
    <div
      role="status"
      className="mb-3 rounded-xl bg-warn-tint px-4 py-3 text-sm text-warn"
    >
      {problem === "offline" && <p>{t.offline}</p>}
      {problem === "signed-out" && (
        <Link href="/login" className="font-medium underline">
          {t.signInToSend}
        </Link>
      )}
      {pending > 0 && (
        <p className="font-medium">
          {t.pendingSales}: {format.number(pending)}
        </p>
      )}
      {rejected > 0 && (
        <p className="font-medium">
          {t.rejectedSales}: {format.number(rejected)}
        </p>
      )}
    </div>
  );
}

function Sheet({
  onClose,
  children,
}: {
  onClose: () => void;
  children: React.ReactNode;
}) {
  const { t } = useI18n();
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => dialog.current?.showModal(), []);
  return (
    <dialog
      ref={dialog}
      onClose={onClose}
      className="w-full max-w-xl rounded-t-2xl bg-white p-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] text-ink"
    >
      <button
        type="button"
        aria-label={t.cancel}
        className="float-end -me-2 -mt-2 grid size-11 place-items-center text-muted"
        onClick={onClose}
      >
        <Icon name="close" className="size-5" />
      </button>
      {children}
    </dialog>
  );
}

function NumberPrompt({
  title,
  label,
  parse,
  onSubmit,
}: {
  title: string;
  label: string;
  parse: (text: string) => number | null;
  onSubmit: (value: number) => void;
}) {
  const { t } = useI18n();
  const [text, setText] = useState("");
  const value = parse(text);
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (value) onSubmit(value);
      }}
    >
      <h2 className="text-lg font-medium">{title}</h2>
      <label className="mt-4 block">
        {label}
        <input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          className="field mt-1 text-2xl"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <button className="btn mt-4 w-full" disabled={!value}>
        {t.add}
      </button>
    </form>
  );
}

function Payment({
  total,
  onPay,
}: {
  total: number;
  onPay: (cashReceived: number | null) => Promise<void>;
}) {
  const { t, format } = useI18n();
  const [text, setText] = useState("");
  const [state, setState] = useState<"idle" | "saving" | "failed">("idle");
  const cash = parseMoney(text);
  const enough = cash !== null && cash >= total;

  async function submit(cashReceived: number | null) {
    setState("saving");
    try {
      await onPay(cashReceived);
    } catch {
      setState("failed");
    }
  }

  return (
    <form
      onSubmit={(event) => {
        event.preventDefault();
        if (enough) submit(cash);
      }}
    >
      <p>{t.total}</p>
      <p className="text-4xl font-semibold tabular-nums">
        {format.money(total)}
      </p>
      <label className="mt-4 block">
        {t.cash}
        <input
          autoFocus
          inputMode="decimal"
          autoComplete="off"
          className="field mt-1 text-2xl"
          value={text}
          onChange={(event) => setText(event.target.value)}
        />
      </label>
      <div className="mt-2 flex flex-wrap gap-2">
        {NOTES.filter((note) => note >= total).map((note) => (
          <button
            key={note}
            type="button"
            className="btn-quiet px-4"
            onClick={() => setText(String(note / 100))}
          >
            {format.number(note / 100)}
          </button>
        ))}
        <button
          type="button"
          className="btn-quiet px-4"
          disabled={state === "saving"}
          onClick={() => submit(null)}
        >
          {t.exact}
        </button>
      </div>
      <p className="mt-4 min-h-7" aria-live="polite">
        {enough ? (
          <>
            {t.change}: <b>{format.money(cash - total)}</b>
          </>
        ) : (
          text && <span className="text-danger">{t.notEnough}</span>
        )}
      </p>
      {state === "failed" && (
        <p role="alert" className="text-danger">
          {t.somethingWrong}
        </p>
      )}
      <button
        className="btn mt-2 w-full"
        disabled={!enough || state === "saving"}
      >
        {t.confirmSale}
      </button>
    </form>
  );
}
