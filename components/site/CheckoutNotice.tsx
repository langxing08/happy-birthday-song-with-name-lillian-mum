"use client";

// The honest checkout-unavailable notice. When a paid checkout bounces back
// from /api/pay/checkout with checkout=unavailable in the URL (the paid
// buttons stay where they are — nothing is hidden), this banner explains
// why: the payment store is awaiting approval (pay_err=session_create_failed*,
// the Waffo store-not-approved case) or checkout is down for another reason.
// Renders nothing without the flag, so ordinary visits are untouched.

import { useEffect, useState } from "react";
import { uiStringsFor } from "../../lib/ui-strings";

export function CheckoutNotice({ language }: { language: string }) {
  const [message, setMessage] = useState("");

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("checkout") !== "unavailable") return;
    const t = uiStringsFor(language);
    const err = (params.get("pay_err") ?? "").toLowerCase();
    setMessage(
      err.startsWith("session_create_failed")
        ? t.checkoutUnavailableStore
        : t.checkoutUnavailableGeneric,
    );
  }, [language]);

  if (!message) return null;
  return (
    <p className="ss-checkout-notice" role="status">
      {message}
    </p>
  );
}
