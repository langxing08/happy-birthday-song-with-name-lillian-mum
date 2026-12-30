// /pricing/ #purchases — the buyer's own record. Every plan on this site is
// a one-time buy, so "manage" here means: see the orders your account or
// device carries, the renders each one has left, and restore a purchase
// made on another device or before signing in. The manage control is part
// of the server-rendered HTML (it works without JavaScript — the Worker
// signs unidentified browsers in and comes back here); the orders list
// fills in after the page loads, from GET /api/pay/portal's JSON answer.

"use client";

import { useCallback, useEffect, useState } from "react";
import type { UiStrings } from "../../lib/ui-strings";

type Order = { order_id: string; tier: string; songs_remaining: number | null; status: string };

export function PurchasesArea({ t }: { t: UiStrings }) {
  const [phase, setPhase] = useState<"loading" | "signedOut" | "ready">("loading");
  const [orders, setOrders] = useState<Order[] | null>(null);
  const [notice, setNotice] = useState("");
  const [restoring, setRestoring] = useState(false);

  const load = useCallback(async () => {
    try {
      // The portal endpoint answers 401 for signed-out visitors (the
      // backend contract). Ask who we are first, so a signed-out page
      // never fires it and never logs a console error.
      const me = await fetch("/api/auth/me", { headers: { accept: "application/json" }, cache: "no-store" });
      if (!me.ok) {
        setPhase("signedOut");
        setOrders(null);
        return;
      }
      const res = await fetch("/api/pay/portal", { headers: { accept: "application/json" } });
      if (res.status === 401) {
        setPhase("signedOut");
        setOrders(null);
        return;
      }
      if (!res.ok) {
        setPhase("ready");
        setOrders(null);
        setNotice(t.purchasesLookupFailed);
        return;
      }
      const data = (await res.json()) as { orders?: Order[] };
      setOrders(data.orders ?? []);
      setPhase("ready");
    } catch {
      setPhase("ready");
      setOrders(null);
      setNotice(t.purchasesLookupFailed);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  async function restore() {
    setRestoring(true);
    setNotice("");
    try {
      const res = await fetch("/api/pay/restore", { method: "POST", headers: { accept: "application/json" } });
      if (res.status === 401) {
        setNotice(t.purchasesSignInFirst);
        return;
      }
      const data = (await res.json().catch(() => null)) as { restored?: unknown[] } | null;
      const n = Array.isArray(data?.restored) ? data.restored.length : 0;
      setNotice(n > 0 ? (n === 1 ? t.purchasesRestoredOne : `${n} ${t.purchasesRestoredMany}`) : t.purchasesRestoreNone);
      if (n > 0) await load();
    } catch {
      setNotice(t.purchasesRestoreError);
    } finally {
      setRestoring(false);
    }
  }

  const label = (tier: string) =>
    tier === "song-1"
      ? t.purchasesSkuSong1
      : tier === "song-3"
        ? t.purchasesSkuSong3
        : tier === "personalized"
          ? t.purchasesSkuPersonalized
          : tier === "custom-lyrics"
            ? t.purchasesSkuCustomLyrics
            : tier === "premium-studio"
              ? t.purchasesSkuPremiumStudio
              : tier === "gift-pack-3"
                ? t.purchasesSkuGiftPack
                : t.purchasesSkuEarlier;

  return (
    <div className="ss-purchases" data-shipsite-purchases="">
      <p className="ss-purchases-manage">
        <a className="ss-quiet-link" href="/api/pay/portal" data-shipsite-billing-portal="" rel="nofollow">
          {t.purchasesManage}
        </a>
        <span className="ss-note">{t.purchasesManageNote}</span>
      </p>
      <p className="ss-purchases-status" role="status" aria-live="polite">
        {notice || (phase === "loading" ? t.purchasesChecking : "")}
      </p>
      {phase === "signedOut" ? (
        <p className="ss-note">
          {t.purchasesSignInLead}{" "}
          <a className="ss-quiet-link" href="/api/auth/google/start?from=%2Fpricing%2F" rel="nofollow">
            {t.purchasesSignInLink}
          </a>
        </p>
      ) : null}
      {orders !== null && orders.length > 0 ? (
        <ul className="ss-purchases-orders">
          {orders.map((o) => (
            <li key={o.order_id}>
              <span className="ss-purchases-sku">{label(o.tier)}</span>
              <span className="ss-purchases-meta">
                {o.songs_remaining ?? 0} {o.songs_remaining === 1 ? t.purchasesSongLeft : t.purchasesSongsLeft}
                {" · "}
                {t.purchasesOrderPaid}
              </span>
            </li>
          ))}
        </ul>
      ) : null}
      {phase === "ready" && orders !== null && orders.length === 0 && !notice ? (
        <p className="ss-note">{t.purchasesEmpty}</p>
      ) : null}
      <button
        type="button"
        className="ss-quiet-link ss-restore"
        onClick={() => void restore()}
        disabled={restoring}
        aria-busy={restoring || undefined}
      >
        {restoring ? t.purchasesRestoring : t.purchasesRestore}
      </button>
    </div>
  );
}
