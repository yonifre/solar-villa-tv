import test from "node:test";
import assert from "node:assert/strict";
import { tzOffset, energyLevel, morningSoc, currentGuest } from "../src/logic.js";
import { buildTexts } from "../src/texts.js";

const levels = { plenty: 60, good: 45, goEasy: 30 }, base = { batteryKwh: 20, levels, hour: 12 };
const lvl = (o) => energyLevel({ ...base, lowSoc: o.soc, ...o });

test("time zones, including daylight saving", () => {
  assert.equal(tzOffset("Asia/Bangkok", Date.UTC(2026, 0, 1) / 1000), 7 * 3600);
  assert.equal(tzOffset("Europe/Athens", Date.UTC(2026, 0, 1) / 1000), 2 * 3600);
  assert.equal(tzOffset("Europe/Athens", Date.UTC(2026, 6, 1) / 1000), 3 * 3600);
});
test("level follows the battery", () => assert.deepEqual([90, 50, 35, 15].map((soc) => lvl({ soc })), [0, 1, 2, 3]));
test("strong sun makes it one step easier", () => assert.equal(lvl({ soc: 50, m10: { pv: 5000, load: 1000, batt: -4000 } }), 0));
test("fast daytime drain makes it one step stricter", () => assert.equal(lvl({ soc: 62, m10: { pv: 100, load: 3000, batt: 2900 } }), 1));
test("a heavy evening makes it one step stricter", () => {
  assert.equal(lvl({ soc: 80, hour: 20, battHour: 1500 }), 1);
  assert.equal(lvl({ soc: 80, hour: 20, battHour: 400 }), 0);
});
test("morning forecast", () => {
  assert.equal(morningSoc({ soc: 80, hour: 20, battHour: 1000, batteryKwh: 20 }), 20);
  assert.equal(morningSoc({ soc: 40, hour: 2, battHour: 1000, batteryKwh: 20 }), 10);
  assert.equal(morningSoc({ soc: 40, hour: 2, battHour: -500, batteryKwh: 20 }), null);
});
test("guest lookup", () => {
  const list = [{ name: "Emma", check_in: "2026-05-01", check_out: "2026-05-04" }, { name: "Liam", check_in: "2026-05-04", check_out: "2026-05-08" }];
  const who = (d, h) => currentGuest({ bookings: list }, d, h)?.name ?? null;
  assert.equal(who("2026-05-01", 9), null);
  assert.equal(who("2026-05-01", 12), "Emma");
  assert.equal(who("2026-05-04", 11), "Emma");
  assert.equal(who("2026-05-04", 12), "Liam");
  assert.equal(who("2026-05-08", 12), null);
  assert.equal(currentGuest({ guest: null }, "2026-05-04", 12), null);
  assert.equal(currentGuest({ guest: { name: "Noa", check_out: "2026-05-09" } }, "2026-05-04", 12).name, "Noa");
  assert.throws(() => currentGuest({ oops: 1 }, "2026-05-04", 12));
});
test("texts can be overridden and use the chosen temperature", () => {
  const t = buildTexts({ acTemp: 26, texts: { red: { title: "Low" } } });
  assert.equal(t.red.title, "Low");
  assert.match(t.orange.advice, /26°/);
});
