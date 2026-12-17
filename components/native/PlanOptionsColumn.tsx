"use client";

// One paid column of the pricing grid: the sizes it sells are visible rows
// (data-shipsite-plan-option, one radio each), and the column's one checkout
// link (data-shipsite-checkout) buys the selected row. Monthly and yearly are
// both in the page's HTML; selecting a row only changes which tier the link
// charges (/api/pay/checkout?plan=<tier id>).

import { useId, useState } from "react";

export type PlanOptionRow = {
  /** The tier id the checkout charges — the payment products' metadata tier. */
  id: string;
  name: string;
  size: string;
  price: string;
  /** The buy button's label for this size — what it buys and what it costs. */
  action: string;
};

export default function PlanOptionsColumn({
  title,
  lead,
  rows,
  actionNote,
  featured,
}: {
  title: string;
  lead?: string;
  rows: PlanOptionRow[];
  actionNote?: string;
  featured?: boolean;
}) {
  const group = useId();
  const [selected, setSelected] = useState(rows[0]?.id ?? "");
  const chosen = rows.find((row) => row.id === selected) ?? rows[0];
  return (
    <article className="ss-plan" data-featured={featured ? "" : undefined}>
      <h3 className="ss-plan-name">{title}</h3>
      {lead ? <p className="ss-plan-terms">{lead}</p> : null}
      <div className="ss-plan-option-list">
        {rows.map((row) => (
          <label
            key={row.id}
            className="ss-plan-option"
            data-shipsite-plan-option=""
            data-product={row.id}
          >
            <input
              type="radio"
              name={group}
              value={row.id}
              checked={selected === row.id}
              onChange={() => setSelected(row.id)}
            />
            <span className="ss-plan-option-body">
              <strong className="ss-plan-option-name">{row.name}</strong>
              <span>{row.size}</span>
              <span className="ss-plan-option-price">{row.price}</span>
            </span>
          </label>
        ))}
      </div>
      <div className="ss-plan-action">
        {chosen ? (
          <a
            className="ss-primary"
            href={`/api/pay/checkout?plan=${encodeURIComponent(chosen.id)}`}
            data-shipsite-checkout=""
            data-product={chosen.id}
          >
            {chosen.action}
          </a>
        ) : null}
        {actionNote ? <p className="ss-note">{actionNote}</p> : null}
      </div>
    </article>
  );
}
