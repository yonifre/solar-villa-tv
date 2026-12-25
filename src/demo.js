// Made-up data for `npm run demo` (no Deye account needed).
// Try ?level=yellow|orange|red, ?hour=20, ?guest=Emma, ?villa=<id>
export function demoStatus(url, now, tz) {
  const q = url.searchParams, level = ["green", "yellow", "orange", "red"].includes(q.get("level")) ? q.get("level") : "green";
  const hour = q.has("hour") ? parseFloat(q.get("hour")) : ((now + tz) % 86400) / 3600;
  const socNow = { green: 86, yellow: 52, orange: 38, red: 19 }[level];
  const sunAt = (h) => (h > 6.5 && h < 18 ? Math.sin(((h - 6.5) / 11.5) * Math.PI) ** 1.3 * 7200 : 0);
  const end = Math.floor(now / 900) * 900, series = [];
  for (let i = 95; i >= 0; i--) {
    const h = (((hour - i / 4) % 24) + 24) % 24;
    // rises with the sun, falls overnight, and always ends at the current level
    const shape = (x) => (x > 7 && x < 16.5 ? 40 + 55 * Math.sin(((x - 7) / 9.5) * Math.PI / 2) : 95 - 55 * ((((x - 16.5) % 24) + 24) % 24) / 14.5);
    series.push({ t: end - i * 900, soc: Math.max(8, Math.min(100, Math.round(shape(h) + (socNow - shape(hour)) * (1 - i / 95)))), pv: Math.round(sunAt(h)) });
  }
  const pv = Math.round(sunAt(hour)), load = pv > 1000 ? 1900 : 2300, low = series.reduce((a, b) => (b.soc < a.soc ? b : a));
  return {
    level, local_hour: hour, age_s: 20, pv_today_kwh: Math.round(series.filter((r) => ((hour - (end - r.t) / 3600) >= 0)).reduce((a, r) => a + r.pv / 4000, 0)),
    sample: { ts: now, pv_w: pv, load_w: load, battery_w: load - pv, soc: socNow },
    low24: { soc: low.soc, ts: low.t }, series, clock_shift: Math.round((hour - ((now + tz) % 86400) / 3600) * 3600),
    guest: q.get("guest") ? { name: q.get("guest").slice(0, 60), check_out: q.get("out") || null } : null,
  };
}
