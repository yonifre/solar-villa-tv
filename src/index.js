// Solar Villa TV: a cron job reads Deye Cloud every minute into D1, and /tv shows it with a welcome for your guests.
// Read-only toward Deye: it never sends commands or changes settings on the inverter.
import cfg from "../villa.config.js";
import { num, tzOffset, energyLevel, morningSoc, currentGuest } from "./logic.js";
import { buildTexts } from "./texts.js";
import { demoStatus } from "./demo.js";

const SLOT = 1800;
const LEVELS = { plenty: 60, good: 45, goEasy: 30, ...cfg.levels };
const TEXTS = buildTexts(cfg);
const nowS = () => Math.floor(Date.now() / 1000);
const ymd = (localTs) => new Date(localTs * 1000).toISOString().slice(0, 10);

/* ---------------- storage ---------------- */
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS samples(ts INTEGER PRIMARY KEY, pv_w REAL, load_w REAL, battery_w REAL, soc REAL)",
  "CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT)",
];
let ready = null;
const init = (env) => (ready ??= env.DB.batch(SCHEMA.map((s) => env.DB.prepare(s))).catch((e) => { ready = null; throw e; }));
const kvGet = async (env, k) => JSON.parse((await env.DB.prepare("SELECT v FROM kv WHERE k=?").bind(k).first())?.v ?? "null");
const kvSet = (env, k, v) => env.DB.prepare("INSERT OR REPLACE INTO kv(k,v) VALUES(?,?)").bind(k, JSON.stringify(v)).run();

/* ---------------- Deye Cloud ---------------- */
async function sha256hex(s) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}
async function token(env) {
  const c = await kvGet(env, "token");
  if (c && nowS() < c.exp - 300) return c.t;
  for (const k of ["DEYE_APP_ID", "DEYE_APP_SECRET", "DEYE_EMAIL", "DEYE_PASSWORD"]) if (!env[k]) throw new Error(`missing secret ${k}`);
  const r = await fetch(`${env.DEYE_BASE_URL}/v1.0/account/token?appId=${encodeURIComponent(env.DEYE_APP_ID)}`, {
    method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ appSecret: env.DEYE_APP_SECRET, email: env.DEYE_EMAIL, password: await sha256hex(env.DEYE_PASSWORD) }),
    signal: AbortSignal.timeout(20000),
  });
  const j = await r.json();
  if (!j.accessToken) throw new Error("Deye login failed: " + (j.msg || r.status));
  await kvSet(env, "token", { t: j.accessToken, exp: nowS() + (parseInt(j.expiresIn) || 3600) });
  return j.accessToken;
}
async function api(env, path, body) {
  const r = await fetch(env.DEYE_BASE_URL + path, {
    method: "POST", headers: { "Content-Type": "application/json", Authorization: "Bearer " + (await token(env)) },
    body: JSON.stringify(body), signal: AbortSignal.timeout(25000),
  });
  const j = await r.json();
  if (j.success === false) {
    if (/token|auth/i.test(j.msg || "")) await kvSet(env, "token", null);
    throw new Error(`${path}: ${j.msg || r.status}`);
  }
  return j;
}
async function station(env) {
  const want = String(env.DEYE_STATION_ID || ""), c = await kvGet(env, "station");
  if (c && c.want === want && nowS() - c.at < 86400) return c;
  const list = (await api(env, "/v1.0/station/listWithDevice", { page: 1, size: 50 })).stationList || [];
  const s = want ? list.find((x) => String(x.id) === want) : list[0];
  if (!s) throw new Error(want ? `station ${want} not found in this Deye account` : "no station in this Deye account");
  const st = { want, at: nowS(), id: s.id, sns: (s.deviceListItems || []).filter((d) => d.deviceType === "INVERTER" && d.deviceSn).map((d) => d.deviceSn) };
  await kvSet(env, "station", st);
  return st;
}

/* ---------------- collecting ---------------- */
async function poll(env) {
  const now = nowS(), st = await station(env);
  const rt = await api(env, "/v1.0/station/latest", { stationId: st.id });
  // When the logger is offline Deye keeps returning its last values. Don't store those as new.
  let lu = num(rt.lastUpdateTime); if (lu > 1e12) lu /= 1000;
  if (lu && now - lu > 900) return;
  let load = null;
  if (st.sns.length) {
    const j = await api(env, "/v1.0/device/latest", { deviceList: st.sns.slice(0, 10) });
    for (const d of j.deviceDataList || []) {
      const L = num((d.dataList || []).find((x) => x.key === "TotalConsumptionPower")?.value);
      if (L != null) load = (load || 0) + L;
    }
  }
  // Deye: battery power is negative while charging and positive while discharging.
  await env.DB.prepare("INSERT OR REPLACE INTO samples VALUES(?,?,?,?,?)")
    .bind(Math.floor(now / 60) * 60, num(rt.generationPower), load ?? num(rt.consumptionPower), num(rt.batteryPower), num(rt.batterySOC)).run();
}
/** After an outage, or on the first run, fill the gap from Deye's own history. */
async function backfill(env, from, to) {
  const st = await station(env);
  for (let lo = from; lo < to; lo += 86400) {
    const j = await api(env, "/v1.0/station/history/power", { stationId: st.id, startTimestamp: lo, endTimestamp: Math.min(lo + 86400, to) });
    const rows = (j.stationDataItems || []).map((it) => env.DB.prepare("INSERT OR IGNORE INTO samples VALUES(?,?,?,?,?)")
      .bind(Math.floor(parseFloat(it.timeStamp)), num(it.generationPower), num(it.consumptionPower), num(it.batteryPower), num(it.batterySOC)));
    for (let i = 0; i < rows.length; i += 90) await env.DB.batch(rows.slice(i, i + 90));
  }
}

/** OPTIONAL phone alert (ntfy.sh): 20:00-02:00, once a night, if the battery would be under 15 % at 08:00. */
async function batteryAlert(env, now) {
  if (!env.ALERT_NTFY_URL) return;
  const local = now + tzOffset(cfg.timeZone, now), hour = (local % 86400) / 3600;
  if (!(hour >= 20 || hour < 2)) return;
  const h = await env.DB.prepare("SELECT AVG(battery_w) b, COUNT(*) n, MAX(ts) m FROM samples WHERE ts>?").bind(now - 3600).first();
  if (h.n < 8 || now - h.m > 900) return;
  const { soc } = await env.DB.prepare("SELECT soc FROM samples ORDER BY ts DESC LIMIT 1").first();
  const morning = morningSoc({ soc, hour, battHour: h.b, batteryKwh: cfg.batteryKwh }), night = ymd(local - 12 * 3600);
  if (morning == null || morning >= 15 || (await kvGet(env, "alert_night")) === night) return;
  const r = await fetch(env.ALERT_NTFY_URL, {
    method: "POST", headers: { Title: `Battery ${Math.round(soc)}%: save power tonight` }, signal: AbortSignal.timeout(10000),
    body: `Using ${(h.b / 1000).toFixed(1)} kW from the battery on average in the last hour. At this pace `
      + (morning <= 0 ? "it runs out before morning." : `about ${Math.round(morning)}% is left at 08:00.`),
  });
  if (r.ok) await kvSet(env, "alert_night", night);   // not delivered: try again next minute
}

async function run(env) {
  if (env.DEMO) return;
  await init(env);
  const now = nowS();
  try {
    const before = (await env.DB.prepare("SELECT MAX(ts) m FROM samples").first()).m;
    await poll(env);
    if (!before || now - before > 900) await backfill(env, Math.max(before ? before + 60 : 0, now - 3 * 86400), now - 60).catch(() => {});
    await batteryAlert(env, now).catch((e) => console.log("alert:", e.message));
    if (now % 3600 < 60) await env.DB.prepare("DELETE FROM samples WHERE ts<?").bind(now - 30 * 86400).run();
    await kvSet(env, "health", { last_ok: now, last_error: null });
  } catch (e) {
    await kvSet(env, "health", { last_ok: (await kvGet(env, "health"))?.last_ok ?? null, last_error: String(e.message || e), at: now });
  }
}

/* ---------------- guest name (optional) ---------------- */
async function guest(env, id, villa, local) {
  if (villa.greeting) return { name: "", greeting: villa.greeting.title, wish: villa.greeting.wish };
  if (!villa.guestApi) return null;
  const now = nowS(), key = "guest:" + id, c = await kvGet(env, key), pick = (j) => currentGuest(j, ymd(local), (local % 86400) / 3600, villa.guestFrom, villa.guestUntil);
  if (c && now - c.at < 300) return pick(c.j);
  try {
    const r = await fetch(villa.guestApi, {
      headers: { Accept: "application/json", ...(env.GUEST_API_KEY ? { Authorization: "Bearer " + env.GUEST_API_KEY } : {}) }, signal: AbortSignal.timeout(5000),
    });
    if (!r.ok) throw new Error("guest API " + r.status);
    const j = await r.json(), g = pick(j);
    await kvSet(env, key, { at: now, j });
    return g;
  } catch (e) {
    console.log("guest:", e.message);
    return c && now - c.at < 6 * 3600 ? pick(c.j) : null;   // booking system down: keep the last answer for a while
  }
}

/* ---------------- what the TV shows ---------------- */
const one = (env, sql, ...a) => env.DB.prepare(sql).bind(...a).first();
const all = async (env, sql, ...a) => (await env.DB.prepare(sql).bind(...a).all()).results;

/** The heavy queries, kept for 10 minutes: this is what keeps the project inside Cloudflare's free daily limit of rows read. */
async function history(env, now, tz) {
  const c = await kvGet(env, "history");
  if (c && now - c.at < 600) return c;
  const dayStart = Math.floor((now + tz) / 86400) * 86400 - tz;
  // Typical load and sun of each half hour in the last 3 days. (CAST: D1 binds JS numbers as REAL, which would turn the slot into a fraction.)
  const prof = await all(env, "SELECT ((ts+CAST(? AS INTEGER))%86400)/1800 s, AVG(load_w) l, AVG(pv_w) p FROM samples WHERE ts>? AND load_w IS NOT NULL GROUP BY s", tz, now - 3 * 86400);
  // Energy = power x time since the previous sample (at most 10 min), so mixed sampling rates stay correct.
  const day = await one(env, "SELECT SUM(pv*d) ws FROM (SELECT pv_w pv, MIN(COALESCE(ts-LAG(ts) OVER (ORDER BY ts),300),600) d FROM samples WHERE ts>=?)", dayStart);
  const h = {
    at: now, prof, pv_today_kwh: Math.round((day.ws || 0) / 3.6e5) / 10,
    low24: await one(env, "SELECT soc, ts FROM samples WHERE ts>? AND soc IS NOT NULL ORDER BY soc, ts DESC LIMIT 1", now - 86400),
    series: await all(env, "SELECT (ts/900)*900 t, ROUND(AVG(soc),1) soc, ROUND(AVG(pv_w)) pv FROM samples WHERE ts>? GROUP BY ts/900 ORDER BY t", now - 86400),
  };
  await kvSet(env, "history", h);
  return h;
}
async function energy(env, now, tz) {
  await init(env);
  const live = await one(env, "SELECT * FROM samples WHERE soc IS NOT NULL ORDER BY ts DESC LIMIT 1");
  if (!live) return { level: null, error: "No data yet. It should appear within a few minutes." };
  const h = await history(env, now, tz), prof = Object.fromEntries(h.prof.map((r) => [r.s, r]));
  // The next 24 h, with a safety margin on both load and sun.
  const avgLoad = h.prof.length ? h.prof.reduce((a, r) => a + r.l, 0) / h.prof.length : 0;
  let soc = live.soc, lowSoc = soc;
  for (let i = 0, t = now; i < 48; i++, t += SLOT) {
    const p = prof[Math.floor(((t + tz) % 86400) / SLOT)] || { l: avgLoad, p: 0 };
    soc = Math.min(100, Math.max(0, soc + (((p.p || 0) * 0.85 - p.l * 1.15) / 1000) * 0.5 / (cfg.batteryKwh / 100)));
    lowSoc = Math.min(lowSoc, soc);
  }
  const hour = ((now + tz) % 86400) / 3600;
  const m10 = await one(env, "SELECT AVG(pv_w) pv, AVG(load_w) load, AVG(battery_w) batt FROM samples WHERE ts>?", now - 600);
  const hr = await one(env, "SELECT AVG(battery_w) b FROM samples WHERE ts>?", now - 3600);
  const lvl = energyLevel({ soc: live.soc, lowSoc, hour, m10, battHour: hr.b, batteryKwh: cfg.batteryKwh, levels: LEVELS });
  return {
    level: ["green", "yellow", "orange", "red"][lvl], local_hour: hour, age_s: now - live.ts, sample: live,
    pv_today_kwh: h.pv_today_kwh, low24: h.low24 && h.low24.soc < live.soc ? h.low24 : { soc: live.soc, ts: live.ts }, series: h.series,
  };
}
async function status(env, id, url) {
  const villa = cfg.villas[id], now = nowS(), tz = tzOffset(cfg.timeZone, now);
  const e = env.DEMO ? demoStatus(url, now, tz) : { ...(await energy(env, now, tz)), guest: await guest(env, id, villa, now + tz) };
  if (e.guest === null && villa.greeting) e.guest = { greeting: villa.greeting.title, wish: villa.greeting.wish };
  return {
    ...e, tz_s: tz, texts: TEXTS,
    villa: { name: villa.name, wifi: villa.wifi, checkoutTime: villa.checkoutTime, rules: villa.rules, tips: villa.tips,
      place: cfg.place, sunline: cfg.sunline, usingLabel: cfg.usingLabel, acTemp: cfg.acTemp ?? 25 },
  };
}

/* ---------------- HTTP ---------------- */
const J = (o, st = 200) => new Response(JSON.stringify(o), { status: st, headers: { "Content-Type": "application/json" } });
const same = (given, key) => {
  if (!key || key.length < 16 || given.length !== key.length) return false;
  let d = 0; for (let i = 0; i < key.length; i++) d |= given.charCodeAt(i) ^ key.charCodeAt(i);
  return d === 0;
};
/** { admin, villa } for a valid key, else null. Each TV key opens only its own villa. */
function access(env, url, req) {
  const ids = Object.keys(cfg.villas), asked = ids.includes(url.searchParams.get("villa")) ? url.searchParams.get("villa") : ids[0];
  if (env.DEMO) return { admin: true, villa: asked };
  const cookie = (req.headers.get("Cookie") || "").match(/(?:^|;\s*)k=([^;]+)/);
  const given = url.searchParams.get("k") || (cookie && decodeURIComponent(cookie[1])) || "";
  if (same(given, env.ADMIN_KEY)) return { admin: true, villa: asked };
  const id = ids.find((v) => same(given, env["TV_KEY_" + v.toUpperCase()]));
  return id ? { admin: false, villa: id } : null;
}
async function handle(req, env) {
  const url = new URL(req.url), p = url.pathname, who = access(env, url, req);
  if (!who) return new Response("This screen needs its private link.", { status: 401 });
  let res;
  if (p === "/") res = new Response(null, { status: 302, headers: { Location: "/tv" + url.search } });
  else if (p === "/tv") res = await env.ASSETS.fetch(new Request(new URL("/tv", url), req));
  else if (p === "/api/status") res = J(await status(env, who.villa, url));
  else if (p === "/api/health" && who.admin) {
    if (env.DEMO) return J({ demo: true });
    await init(env);
    const s = await env.DB.prepare("SELECT COUNT(*) samples, MAX(ts) last FROM samples").first();
    res = J({ ...(await kvGet(env, "health")), samples: s.samples, data_age_s: s.last ? nowS() - s.last : null });
  } else return new Response("Not found", { status: 404 });
  res = new Response(res.body, res);
  res.headers.set("Cache-Control", "no-store");
  res.headers.set("Referrer-Policy", "no-referrer");   // the private link must not leak to other sites
  const k = url.searchParams.get("k");
  if (k && !env.DEMO) res.headers.append("Set-Cookie", `k=${encodeURIComponent(k)}; Path=/; Max-Age=31536000; HttpOnly; Secure; SameSite=Lax`);
  return res;
}

export default {
  fetch: (req, env) => handle(req, env).catch((e) => { console.log(e.stack); return J({ error: "Internal error" }, 500); }),
  scheduled: (_e, env, ctx) => ctx.waitUntil(run(env)),
};
