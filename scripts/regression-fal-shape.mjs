// Regression test for the real fal.ai queue response shape (owner request
// orq_rslmdsc13e #5, verified live 2026-12):
//   • while queued, GET response_url → 400; GET status_url → 202 {status:"IN_QUEUE"}
//   • on COMPLETED, status_url → 200 {status:"COMPLETED"} and only then does
//     GET response_url → 200 with payload {audio:{url}, lyrics, seed, tags}
//     — NO audio_url field anywhere.
// The stub below is written in exactly that shape. A stub that hands back an
// audio_url payload is forbidden: the point of this test is that both fal
// lanes (backend/vocal.mjs vocalPreviewGet and backend/render.mjs
// settleRender) keep waiting through 202 IN_QUEUE, never GET response_url
// before COMPLETED, and extract the audio from payload.audio.url.
//
// Run: node scripts/regression-fal-shape.mjs   (or npm run test:fal-shape)

import { vocalPreviewPost, vocalPreviewGet, vocalAudio } from "../backend/vocal.mjs";
import { settleRender } from "../backend/render.mjs";

// The real queue root comes from the environment at runtime (backend/vocal.mjs reads env.FAL_BASE_URL
// with no default); this harness stubs fetch by URL matching, so any self-consistent test host works.
const FAL_BASE = process.env.FAL_BASE_URL || "https://fal-queue.regression.invalid";
const MODEL = process.env.FAL_MODEL || "regression-model-id"; // never the owner's literal secret value in-tree
const SUBMIT_URL = `${FAL_BASE}/${MODEL}`;
const AUDIO_URL = "https://v3.fal.media/files/regression/fake-preview.wav";
const FAKE_MP3 = new Uint8Array(2048).map((_, i) => i & 0xff);
const STATUS_POLICY = { queue202s: 2 }; // 202 IN_QUEUE twice, then 200 COMPLETED

function assert(cond, msg) {
  if (!cond) {
    console.error(`FAIL: ${msg}`);
    process.exitCode = 1;
  } else {
    console.log(`ok: ${msg}`);
  }
}

// ---------- in-memory D1 ----------
function exec(db, sql, params = []) {
  const q = sql.replace(/\s+/g, " ").trim();
  if (/^SELECT/i.test(q)) {
    if (/FROM vocal_jobs WHERE vocal_id/.test(q)) return db.vocal_jobs.find((r) => r.vocal_id === params[0]) || null;
    if (/FROM vocal_jobs WHERE cache_key/.test(q)) {
      const queued = db.vocal_jobs.filter((r) => r.cache_key === params[0] && r.status === "queued");
      return queued[queued.length - 1] || null;
    }
    if (/FROM vocal_previews WHERE cache_key/.test(q)) return db.vocal_previews.find((r) => r.cache_key === params[0]) || null;
    if (/FROM vocal_previews WHERE audio_key/.test(q)) return db.vocal_previews.find((r) => r.audio_key === params[0]) || null;
    if (/FROM renders WHERE render_id/.test(q)) return db.renders.find((r) => r.render_id === params[0]) || null;
    if (/FROM vocal_ip_limits/.test(q)) {
      const r = db.vocal_ip_limits.find((x) => x.ip === params[0] && x.day === params[1]);
      return r ? { count: r.count } : null;
    }
    return null;
  }
  if (/INSERT INTO vocal_jobs/.test(q)) {
    const cols = q.match(/\(([^)]+)\)/)[1].split(",").map((s) => s.trim());
    const row = {};
    cols.forEach((c, i) => (row[c] = params[i]));
    db.vocal_jobs.push(row);
    return { success: true };
  }
  if (/INSERT INTO vocal_previews/.test(q)) {
    const cols = q.match(/\(([^)]+)\)/)[1].split(",").map((s) => s.trim());
    const row = {};
    cols.forEach((c, i) => (row[c] = params[i]));
    const dup = db.vocal_previews.find((r) => r.cache_key === row.cache_key);
    if (!dup) db.vocal_previews.push(row);
    return { success: true };
  }
  if (/INSERT INTO vocal_ip_limits/.test(q)) {
    const dup = db.vocal_ip_limits.find((x) => x.ip === params[0] && x.day === params[1]);
    if (dup) dup.count += 1;
    else db.vocal_ip_limits.push({ ip: params[0], day: params[1], count: 1 });
    return { success: true };
  }
  if (/UPDATE vocal_jobs SET status = 'balance_exhausted'/.test(q)) {
    const r = db.vocal_jobs.find((x) => x.vocal_id === params[0]);
    if (r) r.status = "balance_exhausted";
    return { success: true };
  }
  if (/UPDATE vocal_jobs SET status = 'failed'/.test(q)) {
    const r = db.vocal_jobs.find((x) => x.vocal_id === params[0]);
    if (r) r.status = "failed";
    return { success: true };
  }
  if (/UPDATE vocal_jobs SET status = 'delivered'/.test(q)) {
    const r = db.vocal_jobs.find((x) => x.vocal_id === params[2]);
    if (r) {
      r.status = "delivered";
      r.audio_key = params[0];
    }
    return { success: true };
  }
  if (/UPDATE renders SET status = 'failed'/.test(q)) {
    const r = db.renders.find((x) => x.render_id === params[0]);
    if (r && r.status !== "delivered") r.status = "failed";
    return { success: true };
  }
  if (/UPDATE renders SET status = 'delivered'/.test(q)) {
    const r = db.renders.find((x) => x.render_id === params[2]);
    if (r && r.status !== "delivered") {
      r.status = "delivered";
      r.audio_b64 = params[0];
      r.audio_url = params[1];
      r.credit_charged = (r.credit_charged || 0) + 1;
    }
    return { success: true };
  }
  // UPDATE plans … (credit draw-down) and anything else: counted no-op
  return { success: true };
}

function makeDb() {
  const db = {
    vocal_jobs: [],
    vocal_previews: [],
    vocal_ip_limits: [],
    renders: [],
    plans: [],
  };
  const prepare = (sql) => ({
    bind: (...params) => ({
      sql,
      params,
      async first(col) {
        const row = exec(db, sql, params);
        if (row == null) return null;
        return col ? row[col] : row;
      },
      async run() {
        return exec(db, sql, params);
      },
    }),
  });
  return {
    db,
    prepare,
    async batch(stmts) {
      for (const s of stmts) await s.run();
      return [];
    },
  };
}

function makeR2() {
  const objects = new Map();
  return {
    objects,
    async put(key, value, opts) {
      objects.set(key, { bytes: value, contentType: opts?.httpMetadata?.contentType || "" });
      return {};
    },
    async get(key) {
      const o = objects.get(key);
      if (!o) return null;
      return { body: o.bytes, size: o.bytes.length };
    },
  };
}

// ---------- the real fal shape, as a fetch stub ----------
function installFalStub(state) {
  // state: { completedAfter, now202 } — `completedAfter` GETs to status_url
  // answer 202 {status:"IN_QUEUE"} / {status:"IN_PROGRESS"}, the next answers
  // 200 {status:"COMPLETED"}.
  const calls = { submit: 0, status: 0, response: 0, responseBeforeCompleted: 0, audio: 0 };
  // completed only once status_url itself has answered 200 COMPLETED —
  // exactly the state the production code is allowed to rely on.
  const isCompleted = () => calls.status > state.completedAfter;
  const realFetch = globalThis.fetch;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || "GET").toUpperCase();
    if (method === "POST" && u === SUBMIT_URL) {
      calls.submit += 1;
      return new Response(
        JSON.stringify({ status_url: `${FAL_BASE}/requests/req_1/status`, response_url: `${FAL_BASE}/requests/req_1`, request_id: "req_1" }),
        { status: 200, headers: { "content-type": "application/json" } },
      );
    }
    if (u === `${FAL_BASE}/requests/req_1/status`) {
      calls.status += 1;
      if (calls.status <= state.completedAfter) {
        const status = calls.status === 1 ? "IN_QUEUE" : "IN_PROGRESS";
        return new Response(JSON.stringify({ status }), {
          status: 202,
          headers: { "content-type": "application/json" },
        });
      }
      return new Response(JSON.stringify({ status: "COMPLETED" }), {
        status: 200,
        headers: { "content-type": "application/json" },
      });
    }
    if (u === `${FAL_BASE}/requests/req_1`) {
      calls.response += 1;
      if (!isCompleted()) {
        calls.responseBeforeCompleted += 1;
        // the real shape: response_url answers 400 while the job runs
        return new Response(JSON.stringify({ detail: "Job not finished" }), { status: 400 });
      }
      // the real payload: audio / lyrics / seed / tags — NO audio_url key
      const payload = { audio: { url: AUDIO_URL, duration: 20.5 }, lyrics: "Happy birthday", seed: 42, tags: ["birthday"] };
      if ("audio_url" in payload) throw new Error("stub carries the forbidden audio_url shape");
      return new Response(JSON.stringify(payload), { status: 200, headers: { "content-type": "application/json" } });
    }
    if (u === AUDIO_URL) {
      calls.audio += 1;
      return new Response(FAKE_MP3, { status: 200, headers: { "content-type": "audio/wav" } });
    }
    return realFetch(url, init);
  };
  return calls;
}

// Fast clock: Date.now follows the sleeps, so the 12 s inline deadline of
// both lanes elapses after a few 3 s poll steps instead of real seconds.
function installFastClock() {
  const realNow = Date.now.bind(Date);
  const realSetTimeout = globalThis.setTimeout.bind(globalThis);
  let vnow = realNow();
  Date.now = () => vnow;
  globalThis.setTimeout = (fn, ms) =>
    realSetTimeout(() => {
      vnow += Math.max(Number(ms) || 0, 1);
      fn();
    }, 0);
  return () => {
    Date.now = realNow;
    globalThis.setTimeout = realSetTimeout;
  };
}

const env = (database) => ({
  DB: database,
  RENDER_AUDIO: makeR2(),
  FAL_KEY: "test-key",
  FAL_BASE_URL: FAL_BASE,
  FAL_MODEL: MODEL,
});

async function jsonOf(res) {
  try {
    return await res.json();
  } catch {
    return null;
  }
}

async function main() {
  const restoreClock = installFastClock();

  try {
    // ---------- case 1: queued → keeps waiting, never a premature failed ----------
    {
      const database = makeDb();
      const e = env(database);
      const state = { completedAfter: Infinity, completed: false };
      const calls = installFalStub(state);

      const postRes = await vocalPreviewPost(
        new Request("https://site.test/api/vocal", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.7" },
          body: JSON.stringify({ name: "Mateo", style: "classic", language: "en" }),
        }),
        e,
      );
      const post = await jsonOf(postRes);
      assert(postRes.status === 200 && post?.status === "queued", `queued case: POST starts one job (status=${post?.status})`);
      assert(calls.submit === 1, "queued case: exactly one fal submit (never re-submits)");

      const getRes = await vocalPreviewGet(new Request(`https://site.test/api/vocal?vocal_id=${post.vocal_id}`), e);
      const get = await jsonOf(getRes);
      assert(getRes.status === 200 && get?.status === "queued", `queued case: inline GET keeps waiting (status=${get?.status}, http=${getRes.status})`);
      assert(calls.status >= 1, "queued case: status_url was polled");
      assert(calls.response === 0 && calls.responseBeforeCompleted === 0, "queued case: response_url was NEVER fetched while queued (real shape: it answers 400)");
      const row = database.db.vocal_jobs.find((r) => r.vocal_id === post.vocal_id);
      assert(row && row.status === "queued", `queued case: job row still queued after the poll window (row.status=${row?.status}), no premature failed`);

      // repeat click while the first job is still in flight: reuse it, never a
      // second fal submit (the owner's duplicate-billing complaint)
      const post2Res = await vocalPreviewPost(
        new Request("https://site.test/api/vocal", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.7" },
          body: JSON.stringify({ name: "Mateo", style: "classic", language: "en" }),
        }),
        e,
      );
      const post2 = await jsonOf(post2Res);
      assert(post2?.cached === true && post2?.vocal_id === post.vocal_id, `queued case: repeat POST while queued reuses the in-flight job (cached=${post2?.cached}, vocal_id matches=${post2?.vocal_id === post.vocal_id})`);
      assert(calls.submit === 1, "queued case: repeat POST while queued does NOT submit a second fal job");
      const jobs = database.db.vocal_jobs.filter((r) => r.cache_key === row.cache_key);
      assert(jobs.length === 1, `queued case: exactly one vocal_jobs row per in-flight input (rows=${jobs.length})`);
    }

    // ---------- case 2: completed → audio from payload.audio.url, delivered, cached ----------
    {
      const database = makeDb();
      const e = env(database);
      const state = { completedAfter: STATUS_POLICY.queue202s, completed: false };
      const calls = installFalStub(state);

      const postRes = await vocalPreviewPost(
        new Request("https://site.test/api/vocal", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.8" },
          body: JSON.stringify({ name: "Mateo", style: "classic", language: "en" }),
        }),
        e,
      );
      const post = await jsonOf(postRes);
      const getRes = await vocalPreviewGet(new Request(`https://site.test/api/vocal?vocal_id=${post.vocal_id}`), e);
      const get = await jsonOf(getRes);
      assert(getRes.status === 200 && get?.status === "delivered", `completed case: poll reaches delivered (status=${get?.status}, http=${getRes.status})`);
      assert(
        calls.status === STATUS_POLICY.queue202s + 1 && calls.response === 1,
        `completed case: ${STATUS_POLICY.queue202s}×202 IN_QUEUE then 200 COMPLETED, and response_url fetched exactly once after that (status=${calls.status}, response=${calls.response})`,
      );
      assert(calls.responseBeforeCompleted === 0, "completed case: response_url never fetched before COMPLETED");
      assert(String(get?.audio_url || "").startsWith("/api/vocal/audio/"), `completed case: audio served from the site (audio_url=${get?.audio_url})`);
      assert(get?.durationMs === 20500, `completed case: duration from payload.audio.duration (seconds→ms) = ${get?.durationMs}`);

      const audioKey = String(get?.audio_url || "").split("/").pop();
      const stored = e.RENDER_AUDIO.objects.get(`previews/${audioKey}`);
      assert(stored && stored.bytes.length === FAKE_MP3.length && stored.contentType === "audio/wav", "completed case: WAV bytes stored in R2 (RENDER_AUDIO) as audio/wav");

      const audioRes = await vocalAudio(new Request(`https://site.test/api/vocal/audio/${audioKey}`), e, audioKey);
      assert(audioRes.status === 200 && audioRes.headers.get("content-type") === "audio/wav", `completed case: GET ${get?.audio_url} → 200 audio/wav (http=${audioRes.status})`);

      const previewRow = database.db.vocal_previews.find((r) => r.cache_key === database.db.vocal_jobs[0].cache_key);
      assert(previewRow && previewRow.audio_key === audioKey, "completed case: vocal_previews row written with the audio key");

      const jobRow = database.db.vocal_jobs[0];
      assert(jobRow.status === "delivered" && jobRow.audio_key === audioKey, "completed case: vocal_jobs row settled to delivered");

      // same-name repeat POST: served from cache, never re-submits to fal
      const submitsBefore = calls.submit;
      const againRes = await vocalPreviewPost(
        new Request("https://site.test/api/vocal", {
          method: "POST",
          headers: { "content-type": "application/json", "cf-connecting-ip": "198.51.100.8" },
          body: JSON.stringify({ name: "Mateo", style: "classic", language: "en" }),
        }),
        e,
      );
      const again = await jsonOf(againRes);
      assert(again?.status === "delivered" && again?.cached === true, `completed case: repeat POST answers cached:true (status=${again?.status}, cached=${again?.cached})`);
      assert(calls.submit === submitsBefore, "completed case: repeat POST never re-submits to fal");
    }

    // ---------- case 3: settleRender (paid lane), same real shape ----------
    {
      const database = makeDb();
      const e = env(database);
      const state = { completedAfter: STATUS_POLICY.queue202s, completed: false };
      const calls = installFalStub(state);

      const row = {
        render_id: "rnd_1",
        account_id: "acc_1",
        status: "queued",
        name: "Mateo",
        style: "classic",
        fal_status_url: `${FAL_BASE}/requests/req_1/status`,
        fal_response_url: `${FAL_BASE}/requests/req_1`,
        credit_charged: 0,
      };
      database.db.renders.push(row);
      const ent = { key: "acc_1", account: "acc_1", tier: "vocal-single" };

      const settled = await settleRender(e, { ...row }, ent);
      assert(settled?.status === "delivered", `render case: settleRender delivers (status=${settled?.status})`);
      assert(calls.response === 1 && calls.responseBeforeCompleted === 0, "render case: response_url fetched once, only after COMPLETED");
      assert(settled?.audio_url === "/api/render/song/rnd_1/audio", `render case: audio_url points at the site route (${settled?.audio_url})`);
      const stored = e.RENDER_AUDIO.objects.get("renders/rnd_1.wav");
      assert(stored && stored.bytes.length === FAKE_MP3.length, "render case: delivered audio stored in R2 (RENDER_AUDIO)");
      assert(database.db.renders[0].status === "delivered" && database.db.renders[0].credit_charged === 1, "render case: renders row delivered, credit charged exactly once");
    }

    // ---------- case 4: render queued → keeps waiting (no premature failed) ----------
    {
      const database = makeDb();
      const e = env(database);
      const state = { completedAfter: Infinity, completed: false };
      const calls = installFalStub(state);

      const row = {
        render_id: "rnd_2",
        account_id: "acc_1",
        status: "queued",
        fal_status_url: `${FAL_BASE}/requests/req_1/status`,
        fal_response_url: `${FAL_BASE}/requests/req_1`,
        credit_charged: 0,
      };
      database.db.renders.push(row);
      const settled = await settleRender(e, { ...row }, { key: "acc_1", account: "acc_1", tier: "vocal-single" });
      assert(settled?.status === "queued", `render queued case: settleRender keeps waiting (status=${settled?.status})`);
      assert(calls.response === 0, "render queued case: response_url never fetched while queued");
      assert(database.db.renders[0].status === "queued", "render queued case: no premature failed write");
    }

    console.log(process.exitCode ? "\nREGRESSION TEST FAILED" : "\nAll real-fal-shape regression checks passed");
  } finally {
    restoreClock();
  }
}

main();
