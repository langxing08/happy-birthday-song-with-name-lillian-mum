"use client";

// The honest payment-failure notice. Two triggers, both read once on mount
// from the URL the visitor actually landed on:
// 1. pay_err in the query — the checkout bounce's failure class (the class
//    list is backend/pay.mjs's: session_create_failed[_403…],
//    product_not_found, payments_unbound). The experiment
//    conv-checkout-start-event-1221 fires on this parameter alone and gives
//    every value — known or not — one honest line: the provider had a
//    temporary problem, try again later. Dismissible: the close button
//    removes it and clears the flag from the address bar, so a reload or a
//    shared link does not resurrect it.
// 2. checkout=unavailable without pay_err — the older honest bounce line,
//    kept for links printed before the flag carried pay_err.
// Renders nothing without a flag, so ordinary visits are untouched, and the
// paid buttons stay where they are — nothing is hidden.

import { useEffect, useState } from "react";
import { uiStringsFor } from "../../lib/ui-strings";

export function CheckoutNotice({ language }: { language: string }) {
  const [notice, setNotice] = useState<{ text: string; fromPayErr: boolean } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const t = uiStringsFor(language);
    const err = (params.get("pay_err") ?? "").toLowerCase();
    if (err) {
      // Known classes and unknown values alike answer with the experiment's
      // one honest line — the visitor needs "temporary, try later", not a
      // diagnosis.
      setNotice({ text: t.payErrNotice, fromPayErr: true });
      return;
    }
    if (params.get("checkout") !== "unavailable") return;
    setNotice({
      text: err.startsWith("session_create_failed")
        ? t.checkoutUnavailableStore
        : t.checkoutUnavailableGeneric,
      fromPayErr: false,
    });
  }, [language]);

  if (!notice) return null;

  const dismiss = () => {
    if (notice.fromPayErr && typeof window !== "undefined") {
      const url = new URL(window.location.href);
      url.searchParams.delete("pay_err");
      url.searchParams.delete("checkout");
      window.history.replaceState(null, "", url.toString());
    }
    setNotice(null);
  };

  return (
    <div className="ss-checkout-notice" data-shipsite-checkout-notice="true">
      <p role="status">{notice.text}</p>
      <button type="button" className="ss-notice-dismiss" onClick={dismiss}>
        {uiStringsFor(language).dismissNotice}
      </button>
    </div>
  );
}
