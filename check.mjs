// Checks Tilefen's public addresses and keeps data/status.json: the current state
// of each part, when it last changed, and the list of outages. Run by
// .github/workflows/check.yml every 5 minutes. Reads public addresses only; needs
// no secrets. Exit code 1 only on the run where something goes down, so GitHub
// mails the owner once per outage, not every 5 minutes.

import fs from "node:fs";

const FILE = "data/status.json";
const PARTS = {
  game: { name: "Game server", url: "https://api.tilefen.com/api/health", json: true },
  site: { name: "Website", url: "https://tilefen.com/", json: false },
};
const KEEP_OUTAGES = 200;
const HEARTBEAT_MS = 60 * 60 * 1000; // save at least once an hour, so "last checked" stays true

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// One try: up when it answers 200 within 10 s (and, for JSON, says ok).
async function tryOnce(part) {
  try {
    const res = await fetch(part.url, { signal: AbortSignal.timeout(10000), headers: { "User-Agent": "tilefen-status" } });
    if (!res.ok) return { up: false, why: `HTTP ${res.status}` };
    if (!part.json) return { up: true };
    const body = await res.json();
    return body.ok ? { up: true, version: body.version } : { up: false, why: "not ok" };
  } catch (e) {
    return { up: false, why: e.name === "TimeoutError" ? "no answer in 10 s" : "unreachable" };
  }
}

// Down only when two tries 20 s apart both fail: one slow moment is not an outage.
async function check(part) {
  const first = await tryOnce(part);
  if (first.up) return first;
  await sleep(20000);
  return tryOnce(part);
}

const now = Date.now();
const data = fs.existsSync(FILE)
  ? JSON.parse(fs.readFileSync(FILE, "utf8"))
  : { since: now, savedAt: 0, parts: {}, outages: [] };

let changed = false, wentDown = false;
for (const [key, part] of Object.entries(PARTS)) {
  const r = await check(part);
  const was = data.parts[key];
  if (!was || was.up !== r.up) {
    changed = true;
    data.parts[key] = { name: part.name, up: r.up, since: now };
    if (!r.up) {
      wentDown = true;
      data.outages.unshift({ part: key, start: now, end: null, why: r.why });
    } else {
      const open = data.outages.find((o) => o.part === key && o.end === null);
      if (open) open.end = now;
    }
  }
  data.parts[key].name = part.name;
  if (r.version && data.parts[key].version !== r.version) { data.parts[key].version = r.version; changed = true; }
  console.log(`${part.name}: ${r.up ? "up" : `DOWN (${r.why})`}`);
}
data.outages = data.outages.slice(0, KEEP_OUTAGES);
data.checkedAt = now;

if (changed || now - (data.savedAt || 0) >= HEARTBEAT_MS) {
  data.savedAt = now;
  fs.writeFileSync(FILE, JSON.stringify(data, null, 1) + "\n");
  console.log("saved");
}
if (wentDown) {
  console.log("::error::Something went down: see the lines above.");
  process.exit(1);
}
