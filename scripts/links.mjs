// Creates a private key for you and one for each TV, stores them in Cloudflare, and writes the links to private-links.txt.
// Usage: npm run links -- https://solar-villa-tv.<your-name>.workers.dev
import { randomBytes } from "node:crypto";
import { existsSync, writeFileSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { pathToFileURL } from "node:url";

const base = (process.argv[2] || "").replace(/\/+$/, "");
if (!/^https:\/\/[^/]+$/.test(base)) { console.error("Usage: npm run links -- https://your-worker-address"); process.exit(1); }
if (existsSync("private-links.txt")) { console.error("private-links.txt already exists. Delete it first if you want new links (the old ones will stop working)."); process.exit(1); }
const cfg = (await import(pathToFileURL("villa.config.js").href)).default, ids = Object.keys(cfg.villas);
const bad = ids.find((v) => !/^[a-z0-9]+$/i.test(v));
if (bad) { console.error(`Villa id "${bad}" may only contain letters and digits.`); process.exit(1); }

const key = () => randomBytes(18).toString("hex"), secrets = { ADMIN_KEY: key() };
for (const v of ids) secrets["TV_KEY_" + v.toUpperCase()] = key();
const r = spawnSync("npx", ["wrangler", "secret", "bulk"], { input: JSON.stringify(secrets), stdio: ["pipe", "inherit", "inherit"], shell: process.platform === "win32" });
if (r.status !== 0) { console.error("Cloudflare did not accept the keys; nothing was written."); process.exit(1); }
writeFileSync("private-links.txt", ["Keep this file private: anyone with a link can see that screen, including the Wi-Fi password.", "",
  ...ids.map((v) => `TV, ${cfg.villas[v].name}:\n${base}/tv?k=${secrets["TV_KEY_" + v.toUpperCase()]}\n`),
  `Admin, connection check:\n${base}/api/health?k=${secrets.ADMIN_KEY}\n`].join("\n"), { mode: 0o600 });
console.log("Done. Your links are in private-links.txt");
