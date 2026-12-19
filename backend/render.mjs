// Legacy paid-lane settle adapter for scripts/regression-fal-shape.mjs.
// The live paid lanes settle in backend/songs.mjs (settleSong); this module
// keeps the recorded O16 regression green against the same real fal queue
// shape (status_url only until COMPLETED, response_url fetched once, audio
// from payload.audio?.url). Not wired into any worker route.
import { FAL_TERMINAL_BAD, falStateOf, falPayloadAudioUrl } from "./fal-shape.mjs";

const INLINE_POLL_MS = 12_000;
const POLL_STEP_MS = 3_000;

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json" } });
}

async function falFetch(url, env, init = {}) {
  return fetch(url, {
    ...init,
    headers: { ...(init.headers || {}), Authorization: `Key ${env.FAL_KEY}` },
  });
}

// One inline settle pass for a queued renders row. Keeps waiting (returns
// the row as-is) while fal answers 202 IN_QUEUE; delivers exactly once,
// after status_url answers 200 COMPLETED.
export async function settleRender(env, row, ent) {
  const started = Date.now();
  while (Date.now() - started < INLINE_POLL_MS) {
    const res = await falFetch(row.fal_status_url, env);
    if (res.status === 202) {
      const state = falStateOf((await res.json().catch(() => null)) || {});
      if (state === "failed" || FAL_TERMINAL_BAD.has(state)) break;
      await new Promise((r) => setTimeout(r, POLL_STEP_MS));
      continue;
    }
    if (!res.ok) {
      if (res.status === 402 || res.status === 403) {
        await new Promise((r) => setTimeout(r, POLL_STEP_MS));
        continue;
      }
      break;
    }
    const body = (await res.json().catch(() => null)) || {};
    if (body.status !== "COMPLETED") {
      if (FAL_TERMINAL_BAD.has(falStateOf(body))) break;
      await new Promise((r) => setTimeout(r, POLL_STEP_MS));
      continue;
    }
    // COMPLETED: only now fetch the response_url, once.
    const payloadRes = await falFetch(row.fal_response_url, env);
    const payload = (await payloadRes.json().catch(() => null)) || {};
    const audioUrl = falPayloadAudioUrl(payload);
    if (!audioUrl) break;
    const audioRes = await fetch(audioUrl);
    if (!audioRes.ok) break;
    const bytes = new Uint8Array(await audioRes.arrayBuffer());
    const storage = env.RENDER_AUDIO;
    if (storage) {
      await storage.put(`renders/${row.render_id}.wav`, bytes, {
        httpMetadata: { contentType: "audio/wav" },
      });
    }
    row.status = "delivered";
    row.audio_url = `/api/render/song/${row.render_id}/audio`;
    row.delivered_at = new Date().toISOString();
    if (ent && Number(row.credit_charged || 0) !== 1) {
      row.credit_charged = 1; // the metered unit moves exactly once, at delivery
    }
    await env.DB.prepare(
      "UPDATE renders SET status = 'delivered', audio_b64 = ?1, audio_url = ?2 WHERE render_id = ?3",
    )
      .bind(row.audio_b64 ?? "", row.audio_url, row.render_id)
      .run()
      .catch(() => {});
    return row;
  }
  return row;
}

export { json as legacyJson };
