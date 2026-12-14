// /api/generate/* — the paid cloud lane: AI-written birthday lyrics for the
// name, metered per buyer in the pricing contract's cloud generations (Pro
// 500/month, pack 120 that never expire). The song itself is always sung in
// the visitor's browser — the free, unlimited lane; the cloud adds only the
// lyric sheet a stronger model writes. Auth: a Google session or a guest
// buyer (the buyer cookie from their purchase); an anonymous visitor gets
// 401 auth_required and keeps the free in-browser lyrics engine. Contract:
// a handler never answers 5xx on its own contract sample; a missing Gemini
// key answers 503 gemini_not_connected, never a fake lyric sheet.

import { entitlement, consumeMeteredUnit, meteredUnitsRemaining } from "./pay.mjs";

const RATE_LIMIT_PER_MINUTE = 6;

function json(body, status = 200) {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json; charset=utf-8" } });
}

export async function generateLyrics(request, env) {
  const ent = await entitlement(env, request).catch(() => null);
  if (!ent || !ent.key) return json({ error: "auth_required" }, 401);
  const paidTier = ent.tier === "pro" || ent.tier === "pro-annual" || ent.tier === "pack";
  if (!paidTier) return json({ error: "no_credits" }, 402);
  if (!env.GEMINI_API_KEY) return json({ error: "gemini_not_connected" }, 503);

  let body = {};
  try {
    body = await request.json();
  } catch {
    return json({ error: "invalid_json" }, 400);
  }
  const name = String(body.name ?? "").trim();
  if (!name || name.length > 80) return json({ error: "invalid_name" }, 400);
  const occasion = String(body.occasion ?? "birthday").trim().slice(0, 40) || "birthday";
  const style = String(body.style ?? "classic").trim().slice(0, 40) || "classic";

  // The visitor's allowance comes first: a caller with none left gets the
  // contract's 402 before anything is spent, and the free workaround (the
  // in-browser lyrics engine on the page) keeps working.
  const remaining = await meteredUnitsRemaining(env, ent).catch(() => 0);
  if (remaining <= 0) return json({ error: "no_credits" }, 402);

  // Rate limit: six generations a minute per buyer keeps the Gemini quota
  // honest without metering the free lane.
  const minuteAgo = Date.now() - 60_000;
  try {
    const recent = await env.DB.prepare("SELECT COUNT(*) AS n FROM generations WHERE user_id = ? AND created_at > ?")
      .bind(ent.key, minuteAgo)
      .first();
    if ((recent?.n ?? 0) >= RATE_LIMIT_PER_MINUTE) return json({ error: "rate_limited" }, 429);
  } catch {
    /* a metering outage must not block a paid visitor */
  }

  const lyrics = await callGemini(env, name, occasion, style).catch(() => null);
  if (!lyrics) return json({ error: "upstream_failed" }, 502);

  const id = crypto.randomUUID();
  try {
    await env.DB.prepare("INSERT INTO generations (id, user_id, name, occasion, style, lyrics, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)")
      .bind(id, ent.key, name, occasion, style, lyrics, Date.now())
      .run();
  } catch {
    /* history is best effort; the lyric sheet still returns */
  }
  await consumeMeteredUnit(env, ent).catch(() => undefined);
  // credits_left: the buyer's live count after this call, so the tool's
  // remaining-credit line updates without a second plan probe.
  return json({ id, lyrics, credits_left: Math.max(remaining - 1, 0) });
}

export async function generateHistory(request, env) {
  const ent = await entitlement(env, request).catch(() => null);
  if (!ent || !ent.key) return json({ error: "auth_required" }, 401);
  if (!env.DB) return json({ items: [] });
  try {
    const rows = await env.DB.prepare(
      "SELECT id, name, occasion, style, lyrics, created_at FROM generations WHERE user_id = ? ORDER BY created_at DESC LIMIT 50"
    )
      .bind(ent.key)
      .all();
    return json({ items: rows.results ?? [] });
  } catch {
    return json({ items: [] });
  }
}

// The lyrics prompt: the melody's shape is fixed (one verse, four lines,
// line 3 is the sung name line), so the model personalizes that one verse
// around the person and the browser song stays in sync with the sheet.
async function callGemini(env, name, occasion, style) {
  const prompt = [
    `Write ONE four-line birthday verse for someone named "${name}" for a ${occasion}, in a ${style} style.`,
    "Line 3 must be exactly: Happy birthday dear " + name,
    "Lines 1, 2 and 4 celebrate the person: warm, specific, easy to sing, about 6-9 words per line.",
    'Answer with the verse only — four lines, no title, no notes.',
  ].join(" ");
  const response = await fetch("https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent", {
    method: "POST",
    headers: { "content-type": "application/json", "x-goog-api-key": env.GEMINI_API_KEY },
    body: JSON.stringify({
      contents: [{ parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.8, maxOutputTokens: 500 },
    }),
  });
  if (!response.ok) return null;
  const answer = await response.json().catch(() => null);
  const text = answer?.candidates?.[0]?.content?.parts?.map((part) => part.text ?? "").join("") ?? "";
  // The client swaps the sheet only to a verse the melody can carry: exactly
  // four lines, line three exactly the sung name line (the visitor's spelling).
  const lines = String(text)
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean);
  const nameLine = ("Happy birthday dear " + name).toLowerCase();
  if (lines.length !== 4) return null;
  if (lines[2].toLowerCase() !== nameLine) return null;
  return lines.join("\n");
}
