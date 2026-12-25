import type { Dictionary, Formatters } from "@/lib/i18n";
import type { RestockOrder } from "@/lib/restock";
import { ActionForm } from "./action-form";

type Action = (error: string | null, form: FormData) => Promise<string | null>;

const COLORS = {
  open: "bg-warn-tint text-warn",
  confirmed: "bg-tint text-brand",
  shipped: "bg-tint text-brand",
  received: "bg-ok-tint text-ok",
};

/** One request, with the next step for whoever is looking at it. */
export function RestockOrderCard({
  order,
  t,
  format,
  showStore = false,
  step,
}: {
  order: RestockOrder;
  t: Dictionary;
  format: Formatters;
  showStore?: boolean;
  step?: { action: Action; submit: string; quantities?: string };
}) {
  const items = (
    <ul className="divide-y divide-line">
      {order.items.map((item) => {
        const quantity = item.received ?? item.confirmed ?? item.requested;
        const unit = item.soldBy === "kg" ? ` ${t.kgShort}` : "";
        return (
          <li
            key={item.productId}
            className="flex items-center justify-between gap-3 py-2.5"
          >
            <div className="min-w-0">
              <p className="truncate">
                <bdi>{item.name}</bdi>
              </p>
              <p className="text-sm text-muted">
                {t.requestedQuantity}: {format.number(item.requested)}
                {unit}
              </p>
            </div>
            {step?.quantities ? (
              <label className="shrink-0 text-sm text-muted">
                {step.quantities}
                <input
                  name={item.productId}
                  required
                  inputMode="decimal"
                  autoComplete="off"
                  defaultValue={quantity}
                  aria-label={`${step.quantities}: ${item.name}`}
                  className="field mt-0.5 block w-24 text-center text-ink"
                />
              </label>
            ) : (
              <p className="shrink-0 font-medium">
                {quantity === 0
                  ? t.notAvailable
                  : `${format.number(quantity)}${unit}`}
              </p>
            )}
          </li>
        );
      })}
    </ul>
  );

  return (
    <article className="panel p-4">
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-semibold">
            {t.order} {order.number}
          </h2>
          <p className="text-sm text-muted">{format.dateTime(order.createdAt)}</p>
        </div>
        <p
          className={`rounded-lg px-2.5 py-1 text-sm font-medium ${COLORS[order.status]}`}
        >
          {t[order.status]}
        </p>
      </div>
      {showStore && (
        <address className="mt-3 not-italic">
          <p className="font-medium">
            <bdi>{order.store.name}</bdi>
          </p>
          <p className="text-sm text-muted">
            <bdi>{order.store.address}</bdi>
          </p>
          <a
            href={`tel:${order.store.phone}`}
            className="inline-block py-2 text-sm text-brand"
          >
            <bdi dir="ltr">{order.store.phone}</bdi>
          </a>
        </address>
      )}
      {step ? (
        <ActionForm
          action={step.action}
          submit={step.submit}
          className="mt-2 grid gap-3"
        >
          {items}
        </ActionForm>
      ) : (
        <div className="mt-2">{items}</div>
      )}
    </article>
  );
}
