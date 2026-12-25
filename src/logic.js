// Pure functions, no network or database, so they can be tested with `npm test`.

export const num = (x) => { const n = parseFloat(x); return Number.isFinite(n) ? n : null; };

/** Seconds between local time and UTC in an IANA time zone, at a given moment (handles daylight saving). */
export function tzOffset(timeZone, ts) {
  const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
    timeZone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric",
  }).formatToParts(ts * 1000).map((x) => [x.type, x.value]));
  return Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second) / 1000 - Math.floor(ts);
}

/**
 * Energy level: 0 = plenty, 1 = good, 2 = go easy, 3 = save power.
 *   soc      battery % now
 *   lowSoc   lowest battery % expected in the next 24 h
 *   hour     local hour, 0-24
 *   m10      averages of the last 10 minutes in watts: { pv, load, batt } (batt > 0 = discharging)
 *   battHour average battery power of the last hour, in watts
 */
export function energyLevel({ soc, lowSoc, hour, m10 = {}, battHour, batteryKwh, levels }) {
  const kwhPerPct = batteryKwh / 100, evening = hour >= 17 || hour < 8;
  // Mostly the battery right now; the forecast only nudges it, because yesterday's empty house says little about tonight's guests.
  const eff = 0.75 * soc + 0.25 * Math.min(lowSoc, soc);
  let lvl = eff >= levels.plenty ? 0 : eff >= levels.good ? 1 : eff >= levels.goEasy ? 2 : 3;
  // Charging fast: the sun gives at least twice what is used, and enough to matter for this battery. One step easier.
  const surplus = m10.pv != null && m10.load != null && m10.pv >= 2 * m10.load && m10.pv - m10.load >= batteryKwh * 1000 / 60;
  if (surplus && lvl > 0) lvl--;
  // Daytime, draining fast: under 6 hours left above a 10 % floor. One step stricter.
  if (!surplus && !evening && m10.batt >= batteryKwh * 1000 / 30 && (soc - 10) * kwhPerPct / (m10.batt / 1000) < 6 && lvl < 3) lvl++;
  // Evening and night: at the pace of the last hour, what is left at 08:00? At most one step stricter.
  const morning = morningSoc({ soc, hour, battHour, batteryKwh });
  if (evening && morning != null) {
    const need = morning < 10 ? 3 : morning < 20 ? 2 : morning < 35 ? 1 : 0;
    if (need > lvl) lvl++;
  }
  return lvl;
}

/** Battery % expected at 08:00 if the last hour's pace continues; null when not discharging. */
export function morningSoc({ soc, hour, battHour, batteryKwh }) {
  if (soc == null || !(battHour > 0)) return null;
  return soc - (battHour / 1000) * (hour >= 8 ? 32 - hour : 8 - hour) / (batteryKwh / 100);
}

/**
 * Finds who is staying now. Accepts { guest: {...} | null }, { bookings: [...] } or a plain list.
 * A booking is { name, check_in: "YYYY-MM-DD", check_out: "YYYY-MM-DD", greeting?, wish? }.
 */
export function currentGuest(json, today, hour, from = 12, until = 12) {
  const clean = (g) => g && (g.name || g.greeting)
    ? { name: String(g.name || "").slice(0, 60), greeting: g.greeting ? String(g.greeting).slice(0, 60) : null,
        wish: g.wish ? String(g.wish).slice(0, 200) : null, check_out: /^\d{4}-\d\d-\d\d$/.test(g.check_out) ? g.check_out : null }
    : null;
  if (json && !Array.isArray(json) && "guest" in json) return clean(json.guest);
  const list = Array.isArray(json) ? json : json?.bookings;
  if (!Array.isArray(list)) throw new Error("guest API: expected { guest }, { bookings: [] } or a list");
  const here = list.filter((b) => b && b.check_in <= today && b.check_out >= today
    && !(b.check_in === today && hour < from) && !(b.check_out === today && hour >= until));
  // On a changeover day the arriving guest wins.
  return clean(here.sort((a, b) => (a.check_in < b.check_in ? 1 : -1))[0]);
}
