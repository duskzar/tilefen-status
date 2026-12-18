// Draws data/status.json (written by check.mjs). Times in the visitor's time zone.
const $ = (id) => document.getElementById(id);
const DAY = 86400000;
const time = new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" });
const day = new Intl.DateTimeFormat(undefined, { dateStyle: "medium" });

function length(ms) {
  const m = Math.round(ms / 60000);
  return m < 60 ? `${Math.max(1, m)} min` : m < 1440 ? `${Math.floor(m / 60)} h ${m % 60} min` : `${Math.floor(m / 1440)} d ${Math.floor((m % 1440) / 60)} h`;
}

function draw(data) {
  const now = Date.now();
  const parts = Object.entries(data.parts);
  const down = parts.filter(([, p]) => !p.up);

  // Right now
  $("now").className = `now ${down.length ? "is-down" : "is-up"}`;
  $("now-text").textContent = down.length
    ? `${down.map(([, p]) => p.name).join(" and ")} down since ${time.format(new Date(Math.min(...down.map(([, p]) => p.since))))}`
    : "Everything is working";

  // Each part
  $("parts").replaceChildren(...parts.map(([, p]) => {
    const row = document.createElement("div");
    row.className = `part ${p.up ? "is-up" : "is-down"}`;
    const name = document.createElement("span");
    name.className = "part-name";
    name.textContent = p.name;
    const state = document.createElement("span");
    state.className = "part-state";
    state.textContent = p.up ? "Working" : "Down";
    row.append(name, state);
    if (p.version) row.title = `Version ${p.version}`;
    return row;
  }));

  // 90 days: minutes down per day, from the outages
  const today = new Date(new Date().toDateString()).getTime();
  const bars = [];
  for (let i = 89; i >= 0; i--) {
    const start = today - i * DAY, end = start + DAY;
    let downMs = 0;
    for (const o of data.outages) {
      const a = Math.max(o.start, start), b = Math.min(o.end ?? now, end);
      if (b > a) downMs += b - a;
    }
    const bar = document.createElement("span");
    const before = end <= data.since;
    bar.className = before ? "bar none" : downMs > 30 * 60000 ? "bar red" : downMs > 0 ? "bar yellow" : "bar green";
    bar.title = before ? `${day.format(new Date(start))}: not watched yet`
      : `${day.format(new Date(start))}: ${downMs ? `down ${length(downMs)}` : "no problems"}`;
    bars.push(bar);
  }
  $("days").replaceChildren(...bars);

  // Past problems
  const items = data.outages.slice(0, 20).map((o) => {
    const li = document.createElement("li");
    const what = document.createElement("span");
    what.className = "outage-what";
    what.textContent = `${data.parts[o.part]?.name ?? o.part} down`;
    const when = document.createElement("span");
    when.className = "quiet";
    when.textContent = o.end
      ? `${time.format(new Date(o.start))}, for ${length(o.end - o.start)}`
      : `since ${time.format(new Date(o.start))} (still going)`;
    li.append(what, when);
    return li;
  });
  $("outages").replaceChildren(...items);
  $("no-outages").hidden = items.length > 0;

  $("checked").textContent = `Checked about every 5 minutes. Last saved ${time.format(new Date(data.savedAt))}.`;
}

async function load() {
  try {
    const res = await fetch(`data/status.json?t=${Date.now()}`, { cache: "no-store" });
    draw(await res.json());
  } catch {
    $("now-text").textContent = "Could not load the status.";
  }
}
load();
setInterval(() => { if (!document.hidden) load(); }, 60000);
