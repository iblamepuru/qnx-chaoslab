// Educational models only. No target resources, IPC endpoints or priorities change.
export function inversion(inherit, medium) {
  let low = 4,
    mid = medium,
    high = 2,
    finish = 0;
  const slots = [];
  for (let t = 0; t < 6 + medium; t++) {
    // L acquires at t=0. H and M release at t=1. H needs L's mutex.
    if (t === 0 || (low && (inherit || !mid))) {
      low--;
      slots.push("L");
    } else if (!low && high) {
      high--;
      slots.push("H");
      if (!high) finish = t + 1;
    } else {
      mid--;
      slots.push("M");
    }
  }
  return { slots, response: finish - 1 };
}
export function rateMonotonic(costs) {
  const periods = [5, 10, 20],
    util = costs.reduce((a, c, i) => a + c / periods[i], 0);
  const bound = 3 * (Math.pow(2, 1 / 3) - 1);
  let pending = [0, 0, 0],
    misses = 0;
  for (let tick = 0; tick < 20; tick++) {
    periods.forEach((p, i) => {
      if (tick % p === 0) pending[i] += costs[i];
    });
    const run = pending.findIndex((n) => n > 0);
    if (run >= 0) pending[run]--;
    periods.forEach((p, i) => {
      if ((tick + 1) % p === 0 && pending[i] > 0) misses++;
    });
  }
  return { util, bound, misses };
}
export function queueModel(burst, filter) {
  // Synthetic IDs only. Four slots are serviced per period, FIFO capacity eight.
  const q = [];
  let refused = 0,
    dropped = 0,
    onTime = 0;
  for (let i = 0; i < 20; i++) {
    for (let j = 0; j < burst; j++) {
      if (filter) refused++;
      else if (q.length < 8) q.push(-1);
      else dropped++;
    }
    if (q.length < 8) q.push(i);
    else dropped++;
    if (q.splice(0, 4).includes(i)) onTime++;
  }
  return { refused, dropped, onTime };
}
export function models(el) {
  if (el.childElementCount) return;
  el.innerHTML = `<header class="flex"><h1>Scheduling lab</h1><span class="grow"></span><span class="mono">Interactive models · No kernel measurements</span></header>
 <section><div class="flex"><h2>Priority inversion</h2><span class="grow"></span><span id="loadText"></span><input aria-label="Medium work" type="range" id="work" min="0" max="14" value="8"></div>
 <p>Low (L) locks the mutex at 0 ms. At 1 ms, high (H) needs the same lock and medium (M) becomes runnable. Each tile represents one millisecond. High must finish within 7 ms of release.</p>
 <div id="slots"></div><p>With priority inheritance, low temporarily inherits high’s priority long enough to release the lock. Medium can run after high finishes.</p></section>
 <div class="pair">
 <section><h2>Rate-monotonic analysis</h2><p>One preemptive CPU, independent periodic tasks, no blocking or overhead. Each deadline equals its period. Edit execution times below.</p>
 <div class="flex">${[5, 10, 20].map((period, i) => `<label>Period ${period} ms<input class="cost" type="number" value="${[1, 3, 4][i]}" min="1" max="${period}" step="1"></label>`).join("")}</div>
 <div id="bound"></div></section>
 <section><h2>IPC queue pressure</h2><p>Twenty synthetic sensor cycles. Eight queue slots and four service slots per cycle. Only this in-memory model receives the extra messages.</p>
 <label class="flex">Unknown IDs per cycle<input type="range" min="0" max="12" id="burst" value="6"><span id="volume"></span></label>
 <div id="queue"></div></section></div>`;
  const id = (x) => document.getElementById(x);
  function refresh() {
    const n = +id("work").value;
    id("loadText").textContent = "Medium work · " + n + " ms";
    id("slots").innerHTML = [false, true]
      .map((inherit) => {
        const { response, slots } = inversion(inherit, n);
        return `<div class="flex"><strong>Inheritance ${inherit ? "on" : "off"}</strong><span class="grow"></span><strong class="${response <= 7 ? "good" : "bad"}">High · ${response} ms · ${response <= 7 ? "PASS" : "FAIL"}</strong></div><div class="timeline">${slots.map((t) => `<span class="${t}">${t}</span>`).join("")}</div>`;
      })
      .join("");
    const inputs = [...el.querySelectorAll(".cost")],
      { util, bound, misses } = rateMonotonic(inputs.map((x) => +x.value));
    id("bound").innerHTML = inputs.some((v) => !v.value || !v.validity.valid)
      ? "<p>Enter whole milliseconds within each period.</p>"
      : `<p>Utilization <b>${(util * 100).toFixed(1)}%</b> · Sufficient bound ${(bound * 100).toFixed(1)}%</p>
   <p>${util <= bound ? "The sufficient test passes." : util > 1 ? "Demand exceeds CPU capacity." : "Above the bound. The test is inconclusive."}</p>
   <strong class="${misses ? "bad" : "good"}">20 ms simulation · ${misses} missed deadlines</strong>`;
    const burst = +id("burst").value;
    id("volume").textContent = burst;
    id("queue").innerHTML = [false, true]
      .map((f) => {
        const q = queueModel(burst, f);
        return `<p>${f ? "Reject unknown IDs" : "Shared FIFO"} · <b>${q.onTime}/20 on time</b><br>${q.refused} refused · ${q.dropped} overflow drops</p>`;
      })
      .join("");
  }
  el.oninput = refresh;
  refresh();
}
