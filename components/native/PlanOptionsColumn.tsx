"use client";

// One pricing column: the sizes it sells as a vertical list of visible rows,
// and one buy button that buys the selected row. Each row carries
// data-shipsite-plan-option with the tier id it buys, and shows that size's
// generations, price and price per generation — so the page's ladder of
// sizes is readable by a visitor and by checkout alike.
import { useState } from "react";

export type PlanOptionRow = {
  /** The tier id the checkout charges ("pro", "pro-annual", "pack"). */
  id: string;
  /** The size's name ("Pro monthly"). */
  name: string;
  /** The generations and their period ("500 cloud generations a month"). */
  size: string;
  /** The price and the price per generation. */
  price: string;
};

export default function PlanOptionsColumn({
  title,
  lead,
  rows,
  buyLabel,
  featured,
}: {
  title: string;
  lead?: string;
  rows: PlanOptionRow[];
  buyLabel: string;
  featured?: boolean;
}) {
  const [selected, setSelected] = useState(rows[0]?.id ?? "");
  const chosen = rows.find((row) => row.id === selected) ?? rows[0];
  const groupName = `plan-size-${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`;
  return (
    <article className={featured ? "ss-plan ss-plan-featured" : "ss-plan"}>
      <h3 className="ss-plan-name">{title}</h3>
      {lead ? <p className="ss-plan-terms">{lead}</p> : null}
      <div role="radiogroup" aria-label={title} className="ss-plan-option-list">
        {rows.map((row) => (
          <label
            key={row.id}
            className="ss-plan-option"
            data-shipsite-plan-option=""
            data-product={row.id}
          >
            <input
              type="radio"
              name={groupName}
              value={row.id}
              checked={chosen?.id === row.id}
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
        <a
          className="ss-primary"
          href={`/api/pay/checkout?plan=${chosen?.id ?? ""}`}
          data-shipsite-checkout=""
          data-product={chosen?.id ?? ""}
        >
          {buyLabel}
        </a>
      </div>
    </article>
  );
}
