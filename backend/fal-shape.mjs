// The real fal.ai queue shape, verified live 2026-12 (owner request
// orq_rslmdsc13e): while a job is queued, GET response_url answers 400 and
// GET status_url answers 202 {status:"IN_QUEUE"}; only when status_url says
// COMPLETED (HTTP 200) does GET response_url carry the finished payload
// {audio:{url}, lyrics, seed, tags} — note: NO audio_url field.
// Both fal lanes (backend/vocal.mjs free previews and backend/render.mjs
// paid renders) poll through these helpers so there is one source of truth.

export const FAL_TERMINAL_BAD = new Set(["ERROR", "FAILED"]);

export function falStateOf(body) {
  return String(body?.status || "").toUpperCase();
}

// Audio url resolution, in order: payload.audio?.url first (the real shape),
// then the legacy audio_url forms, then video_url forms.
export function falPayloadAudioUrl(payload) {
  const candidates = [
    payload?.audio?.url,
    payload?.audio_url?.url,
    payload?.audio_url,
    payload?.video_url?.url,
    payload?.video_url,
  ];
  for (const c of candidates) {
    if (typeof c === "string" && /^https?:\/\//.test(c)) return c;
  }
  return "";
}

// Duration if the payload carries one: audio.duration or duration first
// (the real shape), duration_ms (the legacy field this site once assumed) last.
// A song lasts seconds (ACE-Step: 5–240 s), so a duration under 1000 is
// seconds and is converted to the column's milliseconds; duration_ms (the
// legacy field) is already ms and passes through.
export function falPayloadDurationMs(payload) {
  let n = Number(payload?.audio?.duration) || Number(payload?.duration) || Number(payload?.duration_ms);
  if (!Number.isFinite(n) || n <= 0) return null;
  if (n < 1000) n = n * 1000;
  return Math.round(n);
}
