"use client";

// One pricing column: the sizes it sells as a vertical list of visible rows.
// Paid plans are coming soon — nothing is sold from the page today, so the
// column's action is a "Coming soon" note, not a buy button. Each row carries
// data-shipsite-plan-option with the tier id it describes, and shows that
// size's generations, price and price per generation — so the page's ladder
// of sizes is readable by a visitor.

export type PlanOptionRow = {
  /** The tier id the row describes ("pro", "pro-annual", "pack"). */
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
  comingSoonLabel,
  featured,
}: {
  title: string;
  lead?: string;
  rows: PlanOptionRow[];
  comingSoonLabel: string;
  featured?: boolean;
}) {
  return (
    <article className="ss-plan" data-featured={featured ? "" : undefined}>
      <h3 className="ss-plan-name">{title}</h3>
      {lead ? <p className="ss-plan-terms">{lead}</p> : null}
      <div className="ss-plan-option-list">
        {rows.map((row) => (
          <div
            key={row.id}
            className="ss-plan-option"
            data-shipsite-plan-option=""
            data-product={row.id}
          >
            <span className="ss-plan-option-body">
              <strong className="ss-plan-option-name">{row.name}</strong>
              <span>{row.size}</span>
              <span className="ss-plan-option-price">{row.price}</span>
            </span>
          </div>
        ))}
      </div>
      <div className="ss-plan-action">
        <p className="ss-plan-soon">{comingSoonLabel}</p>
      </div>
    </article>
  );
}
