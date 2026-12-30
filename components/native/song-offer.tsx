"use client";

// The result-area offers for the birthday-song tools: the entry offer (one
// song unlock — the pricing contract's cheapest way in) as the standard
// Paywall card, and beside it the Birthday Pass comparison the contract
// shows at the same moment. Never a modal, never over the player.

import { OfferCard } from "../Paywall";
import type { PaywallOffer } from "../Paywall";
import type { UiStrings } from "../../lib/ui-strings";

export const SONG_UNLOCK_HREF = "/api/pay/checkout?plan=song-unlock";
export const BIRTHDAY_PASS_HREF = "/api/pay/checkout?plan=birthday-pass";

export function songUnlockOffer(t: UiStrings): PaywallOffer {
  return {
    id: "song-unlock-intro",
    tierId: "song-unlock",
    button: t.offerButton,
    terms: t.offerTerms,
    href: SONG_UNLOCK_HREF,
  };
}

export function SongOfferCards({
  uiStrings: t,
  entryOffer,
}: {
  uiStrings: UiStrings;
  entryOffer: PaywallOffer;
}) {
  return (
    <div className="ss-offer-line">
      <OfferCard
        moment="result"
        offer={entryOffer}
        title={t.offerTitle}
        bullets={[t.offerBullet1, t.offerBullet2, t.offerBullet3]}
        workaround={t.limitWorkaround}
      />
      <div
        className="ss-pass-card"
        data-shipsite-paywall=""
        data-shipsite-moment="result"
        data-shipsite-offer="birthday-pass-full"
      >
        <p className="ss-pass-tag">{t.passTag}</p>
        <p className="ss-pass-title">{t.passTitle}</p>
        <a
          className="ss-secondary ss-pass-button"
          href={BIRTHDAY_PASS_HREF}
          data-shipsite-checkout=""
          data-product="birthday-pass"
          data-shipsite-cta=""
          data-shipsite-moment="result"
          data-shipsite-offer="birthday-pass-full"
        >
          {t.passButton}
        </a>
        <p className="ss-pass-terms">{t.passTerms}</p>
      </div>
    </div>
  );
}
