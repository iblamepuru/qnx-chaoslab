import { piWalkthrough } from "./pi.js";
import { warehouse } from "./scene.js";
import { models } from "./models.js";
const $ = (id) => document.getElementById(id);
const buttons = (selector, fn) =>
  document
    .querySelectorAll(selector)
    .forEach((el) => (el.onclick = () => fn(el)));
const ms = (t) => (t == null ? "—" : (t / 1000).toFixed(1) + " ms");
const safe = (v) =>
  String(v)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;");
const modes = {
  baseline: ["Baseline", "M2 12h5l3-8 4 16 3-8h5"],
  drop: [
    "Signal loss",
    "M3 3l18 18M8 5q7-2 13 3M3 8l2-1M6 12l3-1M14 10l4 2M9 16q3-2 6 0M12 20h.1",
  ],
  stale: ["Stale data", "M3 4v6h6M3 10a9 9 0 1 1 2 8M12 7v5l-3 2"],
  delay: [
    "Delay",
    "M12 7v5l4 2M9 2h6M12 2v2M19 5l2 2M21 13a9 9 0 1 1-18 0 9 9 0 0 1 18 0",
  ],
  load: [
    "CPU load",
    "M5 5h14v14H5zM9 9h6v6H9zM9 2v3m6-3v3M2 9h3m-3 6h3m4 4v3m6-3v3m4-13h3m-3 6h3",
  ],
  live: ["Live demo", ""],
};
const ruleNames = [
  "Stop latency",
  "Recovery time",
  "Unsafe motion",
  "Unexpected faults",
  "State errors",
  "Stimulus errors",
];
let mode = "drop",
  limits = { stop_ms: 100, recovery_ms: 130, unexpected: 0 },
  info,
  twin,
  trace,
  index = -1,
  token,
  busy = false,
  playing = false,
  playTimer,
  pair = [],
  history = [],
  liveKey = "",
  trackLabel = "";
const blank = () => ({
  scenario: mode,
  budget: +$("budget").value,
  seconds: +$("seconds").value,
  build: $("build").value,
  limits: { ...limits },
});
const requests = (path, data) =>
  fetch(path, {
    method: "POST",
    headers: { "Content-Type": "application/json", "X-ChaosLab": "1" },
    body: JSON.stringify(data),
  });
function modal(html) {
  $("body").innerHTML = html;
  $("modal").showModal();
}
let piPage, recordedPi;
function page(name) {
  document
    .querySelectorAll("article")
    .forEach((el) => (el.hidden = el.id !== name));
  document
    .querySelectorAll("[data-page]")
    .forEach((b) => b.classList.toggle("active", b.dataset.page === name));
  if (name === "sched") models($("sched"));
  if (name === "pi") stop();
  if (name === "pi" && !piPage) {
    piPage = piWalkthrough(recordedPi, {
      busy: () => busy,
      source: () => (info.remote ? "QNX via SSH" : "Linux host"),
      back: () => page("bench"),
      inspect: (t) => review(t, "Recorded · Live demo"),
      switchCable: () => $("live").onclick(),
      test: async (onRow) => {
        mode = "drop";
        limits = { stop_ms: 100, recovery_ms: 130, unexpected: 0 };
        $("build").value = "A";
        $("seconds").value = "3";
        $("budget").value = "20";
        await start(true, onRow);
        return trace;
      },
    });
  }
  piPage?.(name === "pi");
  if (name === "bench") render();
  window.scrollTo(0, 0);
}
$("openPi").onclick = () => page("pi");
buttons("[data-page]", (b) => page(b.dataset.page));
buttons("[data-view]", (b) => {
  document
    .querySelectorAll("[data-view]")
    .forEach((x) => x.classList.toggle("active", x === b));
  twin?.view(b.dataset.view);
});
$("options").innerHTML = Object.entries(modes)
  .slice(0, 5)
  .map(
    ([k, [name, path]]) =>
      `<button data-option="${k}"><svg viewBox="0 0 24 24" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round" fill="none"><path d="${path}"/></svg>${name}</button>`,
  )
  .join("");
function options() {
  document.querySelectorAll("[data-option]").forEach((b) => {
    b.classList.toggle("active", b.dataset.option === mode);
    b.setAttribute("aria-pressed", b.dataset.option === mode);
  });
  $("seconds").disabled = mode === "baseline";
}
function reset() {
  stop();
  trace = null;
  index = -1;
  options();
  trackLabel = "Ready";
  render();
}
buttons("[data-option]", (b) => {
  mode = b.dataset.option;
  reset();
});
for (const id of ["budget", "seconds", "build"]) $(id).onchange = reset;
$("limits").onclick = () => {
  modal(`<h2>Safety requirements</h2><p>Apply limits to the next run. Stop and recovery times are the worst observed across the trace. All three fixed integrity checks must stay at zero.</p>
 <form id="editor"><div class="flex formrow">${Object.entries(limits)
   .map(
     ([k, v], i) =>
       `<label>${["Stop (ms)", "Recovery (ms)", "Unexpected faults"][i]}<input type="number" name="${k}" required min="0" max="${i === 2 ? 300 : 1000}" value="${v}"></label>`,
   )
   .join("")}</div>
 <button class="primary">Apply limits</button></form>`);
  $("editor").onsubmit = (e) => {
    e.preventDefault();
    limits = Object.fromEntries(
      [...new FormData(e.target)].map(([k, v]) => [k, +v]),
    );
    $("modal").close();
    reset();
  };
};
$("proof").onclick = () => {
  modal(
    "<h2>QNX 8.0 build evidence</h2><p>Linux runs the verified controller bytes over a local pipe. Native pulse transport requires a QNX guest or board. The AArch64 build is for a Pi-class target.</p>" +
      Object.entries(info.proofs)
        .map(
          ([name, p]) =>
            `<details ${name === "proof.txt" ? "open" : ""}><summary>${{ "proof.txt": "A · x86-64", "slow.txt": "B · x86-64", "arm.txt": "A · AArch64" }[name]} · ${p.local ? "local" : "recorded"} build</summary><pre>${safe(p.text)}</pre></details>`,
        )
        .join(""),
  );
};
function plot() {
  const c = $("plot"),
    w = c.clientWidth,
    h = c.clientHeight,
    ctx = c.getContext("2d"),
    d = devicePixelRatio;
  if (!w) return;
  c.width = w * d;
  c.height = h * d;
  ctx.scale(d, d);
  const p = trace?.plan || blank(),
    rows = trace?.rows || [],
    n = p.scenario === "live" ? 300 : 180;
  const max = Math.max(50, ...rows.map((r) => Math.ceil(r.us / 10000) * 10));
  const x = (i) => 41 + (i / n) * (w - 55),
    y = (v) => h - 20 - (v / max) * (h - 31);
  function line(a, b, e, f, color, width = 1) {
    ctx.beginPath();
    ctx.moveTo(a, b);
    ctx.lineTo(e, f);
    ctx.lineWidth = width;
    ctx.strokeStyle = color;
    ctx.stroke();
  }
  ctx.font = "11px monospace";
  ctx.fillStyle = "#a4b4ca";
  ctx.textAlign = "right";
  for (let j = 0; j <= 5; j++) {
    let v = (max * j) / 5;
    line(41, y(v), w - 14, y(v), "#293749");
    ctx.fillText(v + (j === 5 ? " ms" : ""), 36, y(v) + 4);
  }
  ctx.textAlign = "center";
  for (let j = 0; j <= n / 20; j++) {
    if ((w < 460 || n > 180) && j % 2 && j !== n / 20) continue;
    ctx.fillText(j + "s", x(j * 20), h - 3);
  }
  ctx.fillStyle = "#ff816f22";
  if (p.scenario === "live") {
    rows
      .filter((r) => r.fault)
      .forEach((r) => ctx.fillRect(x(r.i), 11, x(1) - x(0) + 0.3, h - 31));
  } else if (p.scenario !== "baseline")
    ctx.fillRect(x(50), 11, x(50 + p.seconds * 20) - x(50), h - 31);
  ctx.setLineDash([5, 5]);
  line(x(0), y(p.budget), x(n), y(p.budget), "#ffba6a", 1.4);
  ctx.setLineDash([]);
  rows.forEach((r, i) => {
    if (!i) return;
    ctx.globalAlpha = i > index ? 0.3 : 1;
    line(
      x(i - 1),
      y(rows[i - 1].us / 1000),
      x(i),
      y(r.us / 1000),
      r.unsafe ? "#ff8587" : "#5aebc3",
      2,
    );
    if (r.rx !== i) line(x(i), y(0), x(i), y(0) - 4, "#ff8587", 4);
  });
  ctx.globalAlpha = 1;
  if (rows[index]) {
    line(x(index), 11, x(index), y(0), "#b2d2ea88");
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.arc(x(index), y(rows[index].us / 1000), 3.2, 0, Math.PI * 2);
    ctx.fill();
  }
}
function eventsFor(rows, required) {
  const ev = [];
  for (const r of rows) {
    const prev = rows[r.i - 1];
    if (!prev) ev.push([0, "Start"]);
    if (r.fault !== !!prev?.fault)
      ev.push([r.i, r.fault ? "Fault begins" : "Input restored"]);
    if (r.unsafe && !prev?.unsafe)
      ev.push([
        r.i,
        (r.rx < 0 ? "Missing" : r.rx !== r.i ? "Stale" : "Late") +
          (r.state === required ? " · Unsafe motion" : " · Stop"),
      ]);
    if (r.state === 1) ev.push([r.i, "Validating"]);
    if (r.state === required && prev && prev.state !== required)
      ev.push([r.i, "Restart"]);
  }
  return ev;
}
function render() {
  const rows = (trace?.rows || []).slice(0, index + 1),
    r = rows.at(-1),
    p = trace?.plan || blank();
  const req = trace?.required || (p.build === "B" ? 4 : 3),
    done = !!trace?.summary;
  const running = r?.state === req,
    hold = r?.state === 0,
    stage = !r ? "idle" : running ? "go" : hold ? "stop" : "check";
  const color = !r ? "" : running ? "good" : hold ? "bad" : "warn";
  const n = p.scenario === "live" ? 300 : 180;
  const distance = rows.filter((r) => r.state === req).length * 0.08;
  if (!$("bench").hidden) twin?.frame(distance, stage);
  $("mode").className = "chip " + color;
  $("mode").textContent = !r
    ? "Ready"
    : hold
      ? "Safe stop"
      : running
        ? "Drive enabled"
        : "Checking " + r.state + "/" + req;
  $("position").textContent =
    `AMR 07  /  ${distance.toFixed(2)} m traveled  /  Cycle ${Math.max(0, index)}`;
  $("sourceTag").textContent =
    trackLabel + (trace ? " · Build " + p.build : "");
  $("export").disabled = !done;
  $("limits").disabled = busy;
  $("run").disabled = busy;
  $("settings").disabled = busy;
  $("live").disabled =
    busy && (p.scenario !== "live" || !r || index >= 285 || !!liveKey);
  $("live").classList.toggle(
    "armed",
    busy && p.scenario === "live" && !r?.fault,
  );
  $("live").textContent =
    busy && p.scenario === "live"
      ? r?.fault
        ? "Reconnect sensor"
        : "Unplug sensor"
      : "Start live demo";
  $("hint").textContent =
    busy && p.scenario === "live"
      ? "Auto-reconnect after " + p.seconds + " s · 0.5 s cooldown"
      : "Disconnect a simulated sensor during a 15 s run.";
  $("run").textContent = busy
    ? "Recording · " + (rows.length / 20).toFixed(1) + " s"
    : "Run test";
  $("clock").textContent =
    (Math.max(0, index) / 20).toFixed(2) + " / " + n / 20 + " s";
  $("seek").max = n - 1;
  $("seek").value = Math.max(index, 0);
  $("seek").disabled = $("play").disabled = !done;
  $("ms").textContent = r ? ms(r.us) : "";
  const lost = r?.rx === -1,
    stale = r && r.rx !== r.i && !lost,
    late = r?.late;
  const reason = !r
    ? "Waiting for input"
    : lost
      ? "No sensor message"
      : stale
        ? "Expected " + r.i + " · received " + r.rx
        : late
          ? "Over " + p.budget + " ms deadline"
          : !running
            ? "Validating fresh samples"
            : r.fault
              ? "Within limits"
              : "All checks clear";
  $("reason").textContent = reason;
  $("reason").className = color;
  const parts = [
    [
      "Sensor",
      lost ? "Disconnected" : stale ? "Stale ID " + r.rx : "Online",
      lost || stale,
    ],
    [
      trace?.source?.startsWith("QNX") ? "QNX pulse" : "Linux pipe",
      lost ? "No input" : late ? "Late sample" : "ID " + r?.rx,
      lost || late || stale,
    ],
    [
      "Controller",
      hold ? "Hold" : running ? "Validated" : r?.state + " of " + req,
      hold,
    ],
    ["Drive", hold ? "Stopped" : running ? "Enabled" : "Stopped", !running],
  ];
  $("nodes").innerHTML = parts
    .map(
      ([name, v, b]) =>
        `<div class="node ${!r ? "" : b ? "bad" : "good"}"><small>${name}</small>${r ? v : "—"}</div>`,
    )
    .join("");
  const verdict = trace?.summary;
  $("result").textContent = done
    ? verdict.passed
      ? "PASS"
      : "FAIL"
    : busy
      ? "Testing"
      : "Ready";
  $("result").className = done ? (verdict.passed ? "good" : "bad") : "";
  const thresholds = [
    limits.stop_ms,
    limits.recovery_ms,
    0,
    limits.unexpected,
    0,
    0,
    0,
  ];
  $("rules").innerHTML = (
    p.scenario === "load" ? [...ruleNames, "Load misses"] : ruleNames
  )
    .map((name, i) => {
      const rule = verdict?.rules[i],
        v = rule?.value,
        st = rule?.status || "—";
      return `<div class="rule"><span>${name}</span><span class="value">${v == null ? "—" : i < 2 ? v.toFixed(1) : v} / ${rule?.limit ?? thresholds[i]}${i < 2 ? " ms" : ""}</span><strong class="${st === "FAIL" ? "bad" : st === "PASS" ? "good" : ""}">${st}</strong></div>`;
    })
    .join("");
  $("counts").innerHTML = [
    ["Misses", rows.filter((r) => r.late).length],
    ["Invalid", rows.filter((r) => r.rx !== r.i).length],
    ["Held cycles", rows.filter((r) => r.state !== req).length],
  ]
    .map(
      ([label, v]) => `<div><small>${label}</small><strong>${v}</strong></div>`,
    )
    .join("");
  $("trace").textContent = r
    ? "PID " +
      trace.pid +
      " · " +
      trace.source +
      (r.process
        ? " · CPU " +
          r.process.cpu_pct +
          "% · RSS " +
          r.process.rss_kib +
          " KiB · " +
          r.process.threads +
          (r.process.threads === 1 ? " thread" : " threads")
        : "")
    : "";
  $("events").innerHTML =
    eventsFor(rows, req)
      .map(
        ([i, v]) =>
          `<button data-at="${i}" ${!done ? "disabled" : ""}><b>${(i / 20).toFixed(2)}s</b>${v}</button>`,
      )
      .join("") || "Start a test to record transitions.";
  plot();
}
function stop() {
  clearInterval(playTimer);
  playing = false;
  $("play").textContent = "Replay";
}
function jump(i) {
  stop();
  index = i;
  render();
}
$("events").onclick = (e) => {
  const el = e.target.closest("[data-at]");
  if (el && !busy) jump(+el.dataset.at);
};
$("seek").oninput = () => jump(+$("seek").value);
$("play").onclick = () => {
  if (playing) {
    stop();
    return;
  }
  if (index === trace.rows.length - 1) index = -1;
  playing = true;
  $("play").textContent = "Pause";
  const start = performance.now(),
    first = index;
  playTimer = setInterval(() => {
    index = Math.min(
      trace.rows.length - 1,
      first + Math.floor((performance.now() - start) / 50),
    );
    if (index === trace.rows.length - 1) stop();
    render();
  }, 50);
};
function review(t, label) {
  if (busy) return;
  trace = t;
  mode = t.plan.scenario === "live" ? "drop" : t.plan.scenario;
  trackLabel = label;
  for (const k of ["budget", "seconds", "build"]) $(k).value = t.plan[k];
  limits = { stop_ms: 100, recovery_ms: 130, unexpected: 0, ...t.plan.limits };
  options();
  page("bench");
  jump(t.rows.length - 1);
}
function remember(t) {
  history.unshift(t);
  history.splice(10);
  $("history").innerHTML =
    "<table><tr><th>Experiment</th><th>Build</th><th>Misses</th><th>Invalid</th><th>P99</th><th>Stop</th><th>Recovery</th><th>Rules</th><th></th></tr>" +
    history
      .map(
        ({ plan: p, summary: s }, i) =>
          `<tr><td>${modes[p.scenario][0]}</td><td>${p.build}</td><td>${s.misses}</td><td>${s.invalid}</td><td>${ms(s.p99_us)}</td><td>${ms(s.stop_us)}</td><td>${ms(s.recovery_us)}</td><td class="${s.passed ? "good" : "bad"}">${s.passed ? "PASS" : "FAIL"}</td><td><button data-history="${i}">Inspect</button></td></tr>`,
      )
      .join("") +
    "</table>";
}
$("history").onclick = (e) => {
  if (e.target.hasAttribute("data-history"))
    review(history[e.target.dataset.history], "Saved run");
};
$("export").onclick = () => {
  const a = document.createElement("a");
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(trace, null, 2)], { type: "application/json" }),
  );
  a.download =
    "chaoslab-" +
    trace.plan.scenario +
    "-" +
    trace.plan.build +
    "-" +
    Date.now() +
    ".json";
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
$("import").onclick = () => $("file").click();
$("file").onchange = async (e) => {
  const file = e.target.files[0];
  if (!file) return;
  try {
    if (file.size > 250000) throw Error();
    const res = await requests("/review", JSON.parse(await file.text()));
    if (!res.ok) throw Error();
    const t = await res.json();
    remember(t);
    review(t, "Imported");
  } catch {
    modal(
      "<h2>Invalid report</h2><p>Choose a single complete trace exported by ChaosLab 2.</p>",
    );
  } finally {
    e.target.value = "";
  }
};
async function collect(plan, live, onRow) {
  let test = { plan, rows: [], started: new Date().toISOString() };
  if (live) {
    trace = test;
    index = -1;
    trackLabel =
      plan.scenario === "live"
        ? "Live · Manual disconnect"
        : "Live · " + modes[plan.scenario][0];
    render();
  }
  const response = await requests("/run", plan);
  if (!response.ok)
    throw Error(
      response.status === 409 ? "Another test is running" : "Invalid test plan",
    );
  token = response.headers.get("X-Control");
  const reader = response.body.pipeThrough(new TextDecoderStream()).getReader();
  let buf = "",
    lastPaint = -100;
  for (;;) {
    const { value, done } = await reader.read();
    if (done) break;
    const lines = (buf + value).split("\n");
    buf = lines.pop();
    for (const line of lines) {
      const msg = JSON.parse(line);
      if (msg.error) throw Error(msg.error);
      if (msg.row) test.rows.push(msg.row);
      else Object.assign(test, msg);
    }
    if (live) {
      index = test.rows.length - 1;
      onRow?.(test.rows.at(-1));
      if (
        !$("bench").hidden &&
        (performance.now() - lastPaint >= 80 || test.summary)
      ) {
        render();
        lastPaint = performance.now();
      }
    }
  }
  if (!test.summary) throw Error("Incomplete trace");
  remember(test);
  return test;
}
async function start(manual = false, onRow) {
  if (busy) return;
  stop();
  busy = true;
  $("pair").disabled = true;
  $("import").disabled = true;
  try {
    const p = blank();
    if (manual) {
      p.scenario = "live";
      document
        .querySelectorAll("[data-option]")
        .forEach((b) => b.classList.remove("active"));
    }
    trace = await collect(p, true, onRow);
    trackLabel = "Recorded · " + modes[p.scenario][0];
  } catch (e) {
    trace = null;
    index = -1;
    trackLabel = "Error";
    modal("<h2>Test interrupted</h2><p>" + safe(e.message) + "</p>");
  } finally {
    busy = false;
    options();
    $("pair").disabled = info.remote;
    $("import").disabled = false;
    token = null;
    render();
  }
}
$("run").onclick = () => start();
$("live").onclick = async () => {
  if (!busy) return start(true);
  liveKey = trace.rows.at(-1)?.fault ? "R" : "D";
  try {
    await requests("/control", { key: liveKey, token });
  } finally {
    liveKey = "";
  }
};
function showPair(label) {
  const [a, b] = pair.map((t) => t.summary),
    delta = (b.recovery_us / a.recovery_us - 1) * 100;
  $("pairLabel").textContent = label;
  const change =
    a.recovery_us && b.recovery_us
      ? Math.abs(delta).toFixed(1) + "% " + (delta > 0 ? "slower" : "faster")
      : "unavailable";
  $("comparison").innerHTML =
    `<h3 class="${delta > 20 ? "bad" : "good"}">Recovery · ${change}</h3>
 <div class="pair">${pair.map(({ plan: p, summary: s, required, sha256 }, i) => `<div><h2>Build ${p.build} · ${required} valid samples</h2><strong class="${s.passed ? "good" : "bad"}">${ms(s.recovery_us)} · ${s.passed ? "PASS" : "FAIL"}</strong><div class="bar ${s.passed ? "good" : "bad"}" style="width:${Math.min(100, s.recovery_us / 2000)}%"></div><p>Limit 130 ms · SHA-256 ${sha256?.slice(0, 12)}</p><button data-inspect="${i}">Inspect trace</button></div>`).join("")}</div>
 <table><tr><th>Metric</th><th>Build A</th><th>Build B</th><th>Difference</th></tr>${[
   ["Stop", "stop_us"],
   ["Recovery", "recovery_us"],
   ["P99", "p99_us"],
   ["Deadline misses", "misses"],
   ["Unsafe motion", "unsafe_motion"],
 ]
   .map(([k, v]) => {
     const fmt = (n) => (v.endsWith("_us") ? ms(n) : n);
     return `<tr><td>${k}</td><td>${fmt(a[v])}</td><td>${fmt(b[v])}</td><td>${a[v] == null || b[v] == null ? "—" : (b[v] > a[v] ? "+" : "") + fmt(b[v] - a[v])}</td></tr>`;
   })
   .join("")}</table>`;
  buttons("[data-inspect]", (el) => review(pair[+el.dataset.inspect], label));
}
$("pair").onclick = async () => {
  if (busy) return;
  stop();
  busy = true;
  $("pair").disabled = $("import").disabled = true;
  $("live").disabled = $("settings").disabled = $("limits").disabled = true;
  try {
    const tests = [];
    for (const build of ["A", "B"]) {
      $("pairLabel").textContent = "Recording " + build + " · 9 s";
      tests.push(
        await collect(
          { scenario: "drop", seconds: 3, budget: 20, build },
          false,
        ),
      );
    }
    pair = tests;
    showPair("Fresh Linux runs");
  } catch (e) {
    $("pairLabel").textContent = e.message;
  } finally {
    busy = false;
    $("pair").disabled = $("import").disabled = false;
    render();
  }
};
async function init() {
  info = await (await fetch("/info")).json();
  $("source").textContent = info.remote ? "QNX · SSH" : "Linux host · x86-64";
  $("build").options[1].disabled = $("pair").disabled = info.remote;
  try {
    twin = warehouse($("scene"));
  } catch {
    $("scene").innerHTML =
      '<img src="/belt.svg" alt="2D conveyor" style="width:100%;margin-top:8%">';
    $("cameraHint").textContent = "WebGL unavailable · 2D fallback";
    document.querySelector(".camera").hidden = true;
  }
  new ResizeObserver(plot).observe($("plot"));
  pair = await Promise.all(
    ["A", "B"].map(async (k) => (await fetch("/sample/" + k)).json()),
  );
  recordedPi = pair[0];
  showPair("Recorded Linux runs");
  remember(pair[0]);
  review(pair[0], "Example · Signal loss");
  if (info.remote) reset();
  $("openPi").disabled = false;
  if (location.hash === "#raspberry-pi") page("pi");
}
init().catch((e) => {
  $("sourceTag").textContent = e.message;
  console.error(e);
});
