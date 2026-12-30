"use client";

// The contact form: the only client behaviour on /contact/. Posts JSON to the
// site's own Worker (POST /api/_site/contact), which stores the message in
// D1; the status line says whether the message was stored. Every word comes
// from lib/ui-strings; the browser's own required/email validation runs first.

import { useState } from "react";
import type { FormEvent } from "react";
import { PrimaryAction } from "../Layout";
import type { UiStrings } from "../../lib/ui-strings";

type ContactPhase = "idle" | "sending" | "stored" | "rateLimited" | "error";

export default function ContactForm({ t }: { t: UiStrings }) {
  const [phase, setPhase] = useState<ContactPhase>("idle");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (phase === "sending") return;
    const form = event.currentTarget;
    const data = new FormData(form);
    setPhase("sending");
    try {
      const response = await fetch("/api/_site/contact", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          name: String(data.get("name") ?? ""),
          email: String(data.get("email") ?? ""),
          message: String(data.get("message") ?? ""),
          // One key per submission. If the connection drops before the response
          // arrives, the browser's automatic retry of this same POST carries
          // the same key; the Worker's dedup check answers it with the
          // original success, so a retried submit is never counted twice.
          dedup: globalThis.crypto?.randomUUID?.() ?? `c-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`,
        }),
      });
      if (response.ok) {
        form.reset();
        setPhase("stored");
      } else {
        setPhase(response.status === 429 ? "rateLimited" : "error");
      }
    } catch {
      setPhase("error");
    }
  }

  const status =
    phase === "stored"
      ? t.contactOk
      : phase === "rateLimited"
        ? t.contactRateLimited
        : phase === "error"
          ? t.contactError
          : "";

  return (
    <form className="ss-contact-fields" data-shipsite-contact onSubmit={onSubmit}>
      <div className="ss-contact-field">
        <label htmlFor="contact-name">{t.contactName}</label>
        <input id="contact-name" name="name" type="text" autoComplete="name" maxLength={100} />
      </div>
      <div className="ss-contact-field">
        <label htmlFor="contact-email">{t.contactEmail}</label>
        <input id="contact-email" name="email" type="email" autoComplete="email" required maxLength={200} />
      </div>
      <div className="ss-contact-field">
        <label htmlFor="contact-message">{t.contactMessage}</label>
        <textarea id="contact-message" name="message" rows={6} required maxLength={4000} />
      </div>
      <PrimaryAction
        type="submit"
        className="ss-contact-send"
        disabled={phase === "sending"}
        aria-busy={phase === "sending" ? true : undefined}
      >
        {phase === "sending" ? t.contactSending : t.contactSend}
      </PrimaryAction>
      <p
        className="ss-contact-status"
        data-shipsite-status
        role="status"
        aria-live="polite"
        data-state={phase === "idle" || phase === "sending" ? "idle" : phase}
      >
        {status}
      </p>
    </form>
  );
}
