import { piScene } from "./pi-scene.js";

export function piWalkthrough(example, controls) {
  const id = (name) => document.getElementById(name);
  const el = id("pi");
  el.innerHTML = `<header class="flex"><h1>Raspberry Pi 4</h1><span class="piSim">3D simulation · No physical hardware</span>
 <span class="grow"></span><button id="piBack">← Test bench</button></header>
 <section class="piBoard">
 <div class="flex piBar"><span id="piState" class="chip good"></span><span class="grow"></span>
 <span class="mono" id="piSource"></span><button id="piReset">Reset view</button></div>
 <div id="piScene"></div>
 <div class="piLabels">
 <div><small>01 &nbsp; INPUT</small><strong>Ultrasonic sensor</strong><span id="piIn"></span></div>
 <div><small>02 &nbsp; DECISION</small><strong>Pi 4 · QNX 8.0</strong><span id="piLogic"></span></div>
 <div><small>03 &nbsp; OUTPUT</small><strong>LED &amp; motor driver</strong><span id="piOut"></span></div>
 </div>
 </section>
 <section class="piActions">
 <div class="piNarration" aria-live="polite"><h2 id="piTitle"></h2><p id="piExplain"></p></div>
 <div class="piButtons"><button id="piCable">Unplug sensor</button><button id="piLive" class="primary">Start live test</button></div>
 </section>
 <section class="piGuide">
 <div class="flex"><h2>How it works</h2><span class="grow"></span><span class="mono" id="piProgress"></span><button id="piPlay">Pause guide</button></div>
 <div class="piSteps">${["Read sensor", "Lose signal", "Check fresh data", "Restart motor"].map((s, i) => `<button data-phase="${i}"><b>0${i + 1}</b> ${s}</button>`).join("")}</div>
 <p id="piNote"></p>
 </section>
 <details class="piInfo"><summary>What changes on a real Raspberry Pi?</summary>
 <p>A board running QNX OS 8.0 would read a level-compatible ultrasonic sensor through a GPIO driver. The controller would validate each reading and command a status LED and a separately powered motor driver. This model illustrates signal flow. Check your board’s pin assignments before wiring. A motor must never be powered from a GPIO pin.</p>
 <p>ChaosLab cross-compiles the controller for AArch64 with <code>make pi-lib</code>. The optional <code>make pi</code> target needs QNX SDP 8.0. Its current agent uses pulse loopback. Physical I/O needs a board-specific adapter and testing. No physical motor or GPIO is controlled by this page.</p></details>`;
  const offline = !controls.test;
  if (offline) {
    id("piBack").hidden = true;
    id("piLive").hidden = true;
  }
  let model;
  try {
    model = piScene(id("piScene"));
  } catch {
    id("piScene").innerHTML =
      '<div class="piFallback">WebGL 2 is unavailable. Follow the signal states below.</div>';
    id("piReset").hidden = true;
  }
  const rowAt = (i) => example.rows[i];
  // Use real stored input and state values, with extra time for the two validation frames.
  const guide = [rowAt(40), rowAt(50), rowAt(110), rowAt(111), rowAt(112)];
  const dwell = [5400, 4500, 1450, 1450, 4000];
  let active = false,
    step = 0,
    auto = !matchMedia("(prefers-reduced-motion: reduce)").matches,
    age = 0;
  let running = false,
    finished = false,
    liveRow = null,
    summary = null,
    stamp = 0,
    raf,
    elapsed = 0,
    slowFrames = 0,
    reduced = false,
    cooldown = 0,
    waiting = false,
    lastMode;
  const steps = [...el.querySelectorAll("[data-phase]")];
  const stateText = (name, txt, color) => {
    id(name).textContent = txt;
    id(name).className = color;
  };
  function update() {
    const isTest = running || finished;
    const row = isTest ? liveRow : guide[step];
    const lost = row?.rx === -1,
      halt = row?.state === 0,
      enabled = row?.state === 3,
      checking = row && !halt && !enabled;
    const mode = !row ? "waiting" : halt ? "stop" : checking ? "verify" : "go";
    const status = !row
      ? "Starting…"
      : halt
        ? "Safe stop"
        : checking
          ? "Checking " + row.state + "/3"
          : "Motor running";
    const color = halt ? "bad" : !enabled ? "warn" : "good";
    const phase = halt
      ? 1
      : checking
        ? 2
        : (!isTest && step === 4) ||
            (isTest && lastStop >= 0 && row?.i > lastStop)
          ? 3
          : 0;
    if (lastMode !== mode + lost) {
      model?.state(mode, lost);
      lastMode = mode + lost;
    }
    stateText("piState", status, "chip " + color);
    stateText(
      "piIn",
      !row
        ? "Waiting"
        : lost
          ? "Cable disconnected"
          : row.late
            ? "Late reading"
            : "Fresh reading",
      halt ? "bad" : "good",
    );
    stateText(
      "piLogic",
      !row
        ? "Waiting"
        : halt
          ? "Input rejected"
          : enabled
            ? "Drive enabled"
            : row.state + " of 3 valid",
      color,
    );
    stateText(
      "piOut",
      !row
        ? "Waiting"
        : halt
          ? "Red · Stopped"
          : checking
            ? "Amber · Stopped"
            : "Green · Spinning",
      color,
    );
    id("piSource").textContent = isTest
      ? (running ? "Live" : "Completed") + " · " + controls.source() + " · A"
      : (auto ? "Guided replay" : "Explore") + " · Linux trace A";
    const titles = [
      "Fresh readings keep the wheel turning",
      lost
        ? "No sensor message. The drive stops."
        : "A late reading stops the drive.",
      "Is the signal reliable again?",
      "Three fresh readings enable the drive",
    ];
    const notes = [
      "The sensor sends a reading every 50 ms. The controller accepts it and enables the motor driver.",
      lost
        ? "The controller rejects the missing input on this cycle. It turns the indicator red and disables the drive."
        : "The reading arrived after the 20 ms deadline. The drive stays off until three consecutive cycles pass.",
      "The controller needs three good readings in a row. The LED stays amber and the motor remains off.",
      "The third valid sample clears the hold. The LED turns green and the wheel resumes spinning.",
    ];
    const title = !row
      ? "Waiting for the first cycle"
      : finished
        ? summary.passed && !summary.invalid
          ? "Live test complete · No disconnect"
          : "Live test " + (summary.passed ? "passed" : "failed")
        : titles[phase];
    const explanation = !row
      ? "The motor is disabled until the controller reports valid input."
      : finished
        ? summary.invalid +
          " invalid samples · " +
          summary.misses +
          " deadline misses · " +
          summary.unsafe_motion +
          " unsafe motion cycles. " +
          (summary.stop_us == null
            ? "No stop recorded."
            : "Stop decision " +
              (summary.stop_us / 1000).toFixed(2) +
              " ms. " +
              (summary.recovery_us == null
                ? "The final stop did not clear before the test ended."
                : "Recovery " +
                  (summary.recovery_us / 1000).toFixed(1) +
                  " ms."))
        : notes[phase];
    if (id("piTitle").textContent !== title) id("piTitle").textContent = title;
    if (id("piExplain").textContent !== explanation)
      id("piExplain").textContent = explanation;
    const done = finished || (!auto && step === 4);
    id("piPlay").textContent = running
      ? "Live test"
      : done
        ? "Replay guide"
        : auto
          ? "Pause guide"
          : "Play guide";
    id("piPlay").disabled = running;
    id("piCable").textContent = finished
      ? "Inspect test"
      : lost
        ? "Reconnect sensor"
        : "Unplug sensor";
    id("piCable").disabled = finished
      ? controls.busy()
      : running && (waiting || !row || row.i >= 285 || row.i < cooldown);
    id("piCable").classList.toggle("restore", !!lost);
    id("piLive").textContent = running
      ? "Testing · " + (((row?.i ?? 0) + 1) / 20).toFixed(1) + " / 15 s"
      : finished
        ? "Run again"
        : "Start live test";
    id("piLive").disabled = controls.busy() || running;
    id("piProgress").textContent = isTest
      ? "Cycle " + (row?.i ?? 0) + " / 299"
      : checking
        ? "Slow motion · " + row.state + " / 3"
        : "Step " + (phase + 1) + " / 4";
    steps.forEach((b, i) => {
      b.disabled = running;
      b.classList.toggle("current", i === phase);
      b.setAttribute("aria-pressed", i === phase);
    });
    id("piNote").textContent = offline
      ? "This offline guide uses a recorded Linux test. Unplug and reconnect the sensor to try it yourself. Drag to rotate or scroll to zoom."
      : running
        ? "Use Unplug sensor during the test. The virtual cable reconnects automatically after 3 s. The last 0.75 s is reserved for recovery."
        : finished
          ? resultHint()
          : "The guide uses a recorded Linux run and slows down recovery. Start live test runs the compiled controller with a virtual sensor. Drag to rotate or scroll to zoom.";
  }
  function resultHint() {
    const failures = summary.rules
      .filter((rule) => rule.status === "FAIL")
      .map((rule) => rule.name);
    if (failures.length) {
      const cause =
        summary.unexpected_faults && summary.misses
          ? "A late reading outside the disconnect also stops the motor. "
          : "";
      return (
        cause +
        "Failed checks include " +
        failures.join(", ") +
        ". Select Inspect test to see the affected cycles."
      );
    }
    if (!summary.invalid)
      return "Run again and unplug the sensor during the 15-second test to measure the stop and restart.";
    return "Inspect the measured trace in the test bench or replay the walkthrough. The LED and motor remain simulated.";
  }
  let lastStop = -1,
    completedTrace;
  function go(i, play) {
    if (running) return;
    finished = false;
    step = i;
    age = 0;
    auto = play;
    update();
  }
  function tick(now) {
    if (!active) return;
    raf = requestAnimationFrame(tick);
    if (document.hidden) {
      stamp = 0;
      return;
    }
    if (stamp && now - stamp < (reduced ? 145 : 45)) return;
    const dt = stamp ? Math.min(250, now - stamp) : 0;
    stamp = now;
    elapsed += dt;
    // On a slow GPU, spend less time drawing during a measurement.
    // Sensor sampling and every test limit remain unchanged.
    if (running && !reduced && dt > 95 && ++slowFrames >= 3) {
      reduced = true;
      model?.reduceCost(true);
    }
    if (!running && !finished && auto) {
      age += dt;
      if (age >= dwell[step]) go(Math.min(step + 1, 4), step < 4);
    }
    model?.frame(elapsed / 1000, dt / 1000);
    if (!running && id("piLive").disabled !== controls.busy()) update();
  }
  id("piReset").onclick = () => model?.reset();
  id("piBack").onclick = controls.back;
  steps.forEach((b, i) => (b.onclick = () => go([0, 1, 2, 4][i], i === 2)));
  id("piPlay").onclick = () => {
    if (finished || (!auto && step === 4)) go(0, true);
    else {
      auto = !auto;
      update();
    }
  };
  id("piCable").onclick = async () => {
    if (finished) {
      controls.inspect(completedTrace);
      return;
    }
    if (!running) {
      if (step === 1) go(2, true);
      else go(1, false);
      return;
    }
    waiting = true;
    update();
    try {
      await controls.switchCable();
    } finally {
      waiting = false;
      update();
    }
  };
  id("piLive").onclick = async () => {
    if (offline || controls.busy() || running) return;
    running = true;
    finished = false;
    summary = null;
    liveRow = null;
    lastStop = -1;
    cooldown = 0;
    auto = false;
    update();
    try {
      const trace = await controls.test((row) => {
        if (!row) return;
        if (liveRow?.fault && !row.fault) cooldown = row.i + 10;
        if (row.state === 0) lastStop = row.i;
        const changed =
          liveRow?.state !== row.state || liveRow?.fault !== row.fault;
        liveRow = row;
        if (changed || row.i % 2 === 0) update();
      });
      if (trace?.summary) {
        completedTrace = trace;
        summary = trace.summary;
        finished = true;
      }
    } finally {
      running = reduced = false;
      slowFrames = 0;
      model?.reduceCost(false);
      step = 0;
      update();
    }
  };
  return (show) => {
    active = show;
    cancelAnimationFrame(raf);
    stamp = 0;
    if (show) {
      update();
      raf = requestAnimationFrame(tick);
    }
  };
}
