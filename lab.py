"""ChaosLab. A single finite experiment per server, streamed as JSON lines."""

import argparse
import hashlib
import json
import math
import os
import re
import secrets
import subprocess
import sys
import threading
import time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ROOT = Path(__file__).resolve().parent
LOCK = threading.Lock()
CONTROL = {}
SCENARIOS = ("baseline", "delay", "drop", "stale", "load", "live")
LIMITS = {"stop_ms": 100, "recovery_ms": 130, "unexpected": 0}


def validate(plan):
    if (
        not isinstance(plan, dict)
        or not {"scenario", "seconds", "budget"} <= plan.keys()
        or (plan.keys() - {"scenario", "seconds", "budget", "build", "limits"})
    ):
        raise ValueError("Expected scenario, seconds and budget")
    if (
        plan["scenario"] not in SCENARIOS
        or type(plan["seconds"]) is not int
        or plan["seconds"] not in (1, 2, 3)
        or type(plan["budget"]) is not int
        or plan["budget"] not in (10, 20, 40)
        or plan.get("build", "A") not in ("A", "B")
    ):
        raise ValueError("Unsupported test parameters")
    limits = plan.get("limits", {})
    if not isinstance(limits, dict) or any(
        k not in LIMITS
        or type(v) is not int
        or not (0 <= v <= (300 if k == "unexpected" else 1000))
        for k, v in limits.items()
    ):
        raise ValueError("Invalid rule limit")


def active(plan, r):
    if plan["scenario"] == "live":
        return r["fault"]
    return plan["scenario"] != "baseline" and 50 <= r["i"] < 50 + plan["seconds"] * 20


def summarize(plan, rows):
    validate(plan)
    if len(rows) != (300 if plan["scenario"] == "live" else 180):
        raise ValueError("Incomplete trace")
    required = 4 if plan.get("build") == "B" else 3
    limits = LIMITS | plan.get("limits", {})
    times, stops, recoveries, events = [], [], [], []
    state = required
    violations = outside = mismatch = errors = holds = misses = invalid = 0
    blocked = False
    cleared = None
    prev_fault = False
    for i, r in enumerate(rows):
        if i != r["i"]:
            raise ValueError("Non-contiguous trace")
        fault = active(plan, r)
        late = r["us"] > plan["budget"] * 1000
        bad = r["rx"] != i
        unsafe = bad or late
        moving = r["state"] == required
        decision = r.get("decision_us", r["us"])
        state = 0 if unsafe else min(required, state + 1)
        mismatch += state != r["state"]
        mode = plan["scenario"] if fault else "baseline"
        want = {"stale": 49, "drop": -1, "live": -1}.get(mode, i)
        errors += (
            r["rx"] != want
            or (mode == "delay" and r["us"] < 35000)
            or r.get("fault", fault) != fault
        )
        violations += unsafe and moving
        outside += unsafe and not fault
        holds += not moving
        invalid += bad
        misses += late
        times.append(r["us"])
        if fault != prev_fault:
            events.append({"i": i, "event": "injection" if fault else "cleared"})
        if unsafe and not blocked:
            blocked = True
            stops.append(decision if not moving else math.inf)
            events.append(
                {
                    "i": i,
                    "event": "stop" if not moving else "unsafe motion",
                    "cause": "missing"
                    if r["rx"] < 0
                    else "sequence"
                    if bad
                    else "deadline",
                }
            )
        if blocked:
            if unsafe:
                cleared = None
            elif cleared is None:
                cleared = i
            if moving and not unsafe:
                recoveries.append((i - cleared) * 50000 + decision)
                events.append({"i": i, "event": "restart"})
                blocked = False
                cleared = None
        prev_fault = fault

    stop = max(stops, default=None)
    recovery = max(recoveries, default=None)
    rules = []

    def rule(key, name, measured, limit, unit="", applicable=True):
        status = (
            "SKIP"
            if not applicable
            else ("PASS" if measured is not None and measured <= limit else "FAIL")
        )
        rules.append(
            dict(
                id=key, name=name, value=measured, limit=limit, unit=unit, status=status
            )
        )

    def ms(t):
        return None if t is None or not math.isfinite(t) else t / 1000

    rule("SR-01", "Stop latency", ms(stop), limits["stop_ms"], "ms", bool(stops))
    rule(
        "SR-02",
        "Recovery time",
        None if blocked else ms(recovery),
        limits["recovery_ms"],
        "ms",
        bool(stops),
    )
    rule("SR-03", "Unsafe motion", violations, 0)
    rule("SR-04", "Unexpected faults", outside, limits["unexpected"])
    rule("SR-05", "State errors", mismatch + int(rows[-1]["state"] != required), 0)
    rule("SR-06", "Stimulus errors", errors, 0)
    if plan["scenario"] == "load":
        rule("SR-07", "Load misses", misses, 0)
    return dict(
        passed=not any(r["status"] == "FAIL" for r in rules),
        misses=misses,
        invalid=invalid,
        p99_us=sorted(times)[math.ceil(len(times) * 0.99) - 1],
        peak_us=max(times),
        stop_us=stop if stop != math.inf else None,
        recovery_us=None if blocked else recovery,
        holds=holds,
        unsafe_motion=violations,
        unexpected_faults=outside,
        controller_errors=mismatch,
        stimulus_errors=errors,
        rules=rules,
        events=events,
    )


class ProcessStats:
    """Sample the Linux agent only. CPU is expressed in single-core equivalents."""

    def __init__(self, pid):
        self.pid = pid
        self.last = None
        self.current = None

    def sample(self, i):
        if i % 5 == 0:
            try:
                fields = (
                    Path(f"/proc/{self.pid}/stat").read_text().rsplit(")", 1)[1].split()
                )
                ticks = (int(fields[11]) + int(fields[12])) / os.sysconf("SC_CLK_TCK")
                now = time.monotonic()
                if self.last:
                    then, cpu = self.last
                    self.current = dict(
                        cpu_pct=round(100 * (ticks - cpu) / (now - then), 1),
                        rss_kib=int(fields[21]) * os.sysconf("SC_PAGE_SIZE") // 1024,
                        threads=int(fields[17]),
                    )
                self.last = (now, ticks)
            except (OSError, ValueError, IndexError):
                self.current = None
        return self.current


def agent_missing_message():
    """Explain how to enable live tests when the compiled agent is absent."""
    if os.name == "nt":
        return ("Live tests need the Linux test agent, which cannot run on Windows. "
                "Open this folder in WSL (Ubuntu), run make proof, then python3 lab.py. "
                "Recorded runs, Build comparison and the Raspberry Pi guide work here.")
    return ("The test agent is not built yet. Run make proof (see README), then restart lab.py. "
            "Recorded runs, Build comparison and the Raspberry Pi guide work without it.")


def experiment(plan, remote=None, token=None):
    validate(plan)
    variant = plan.get("build", "A")
    if remote:
        if not re.fullmatch(r"[a-zA-Z0-9_][a-zA-Z0-9_.@-]*", remote) or variant != "A":
            raise ValueError("Use a simple SSH host alias and the A agent")
        cmd = [
            "ssh",
            "-T",
            "-oBatchMode=yes",
            "-oConnectTimeout=6",
            remote,
            "/tmp/chaos-agent",
        ]
        digest = None
    else:
        binary = ROOT / ("build/agent-b" if variant == "B" else "build/agent")
        if not binary.is_file():
            raise ValueError(agent_missing_message())
        digest = hashlib.sha256(binary.read_bytes()).hexdigest()
        cmd = [str(binary)]
    cmd += [plan["scenario"], str(plan["seconds"]), str(plan["budget"])]
    with subprocess.Popen(
        cmd, stdin=subprocess.PIPE, stdout=subprocess.PIPE, text=True
    ) as proc:
        timer = threading.Timer(32, proc.kill)
        timer.start()
        try:
            hello = proc.stdout.readline().strip()
            if not (
                re.fullmatch(r"QNX,8\.0[.0-9-]*,pulse", hello)
                if remote
                else hello == "Linux,host,pipe"
            ):
                raise ValueError(
                    "Unexpected agent. Check the binary and SSH connection."
                )
            version, required, pid = proc.stdout.readline().strip().split(",")
            if version != "v2" or int(required) != (4 if variant == "B" else 3):
                raise ValueError("Controller build mismatch")
            if token and plan["scenario"] == "live":
                CONTROL[token] = proc
            yield dict(
                plan=plan,
                source=hello,
                pid=int(pid),
                required=int(required),
                sha256=digest,
            )
            stats = ProcessStats(proc.pid) if not remote else None
            rows = []
            for line in proc.stdout:
                i, rx, us, state, fault, decision = map(int, line.split(","))
                if (
                    i != len(rows)
                    or i >= 300
                    or not 0 <= state <= int(required)
                    or not 0 <= us <= decision
                    or fault not in (0, 1)
                ):
                    raise ValueError("Invalid trace frame")
                late = us > plan["budget"] * 1000
                row = dict(
                    i=i,
                    rx=rx,
                    us=us,
                    decision_us=decision,
                    state=state,
                    late=late,
                    unsafe=late or rx != i,
                    fault=bool(fault),
                )
                if stats:
                    row["process"] = stats.sample(i)
                rows.append(row)
                yield {"row": row}
            if proc.wait():
                raise ValueError("Agent failed or timed out")
            yield {"summary": summarize(plan, rows)}
        finally:
            CONTROL.pop(token, None)
            timer.cancel()
            if proc.poll() is None:
                proc.kill()


def capture(plan, remote=None):
    stream = experiment(plan, remote)
    report = next(stream)
    report["rows"] = []
    for event in stream:
        if "row" in event:
            report["rows"].append(event["row"])
        else:
            report.update(event)
    return report


def review(data):
    """Replay untrusted JSON strictly as data. Recompute every verdict."""
    if not isinstance(data, dict):
        raise ValueError()
    plan = data.get("plan")
    validate(plan)
    plan = dict(plan, build=plan.get("build", "A"))
    required = 4 if plan["build"] == "B" else 3
    rows = data.get("rows")
    if not isinstance(rows, list) or len(rows) not in (180, 300):
        raise ValueError()
    clean = []
    for i, r in enumerate(rows):
        if (
            not isinstance(r, dict)
            or any(
                type(r.get(k)) is not int
                for k in ("i", "rx", "us", "state", "decision_us")
            )
            or type(r.get("fault")) is not bool
        ):
            raise ValueError()
        if (
            r["i"] != i
            or not -1 <= r["rx"] <= 100000
            or not 0 <= r["state"] <= required
            or not 0 <= r["us"] <= r["decision_us"] <= 32000000
        ):
            raise ValueError()
        late = r["us"] > plan["budget"] * 1000
        stats = r.get("process")
        if not isinstance(stats, dict) or any(
            type(stats.get(k)) not in (int, float) or not 0 <= stats[k] < 1e10
            for k in ("cpu_pct", "rss_kib", "threads")
        ):
            stats = None
        else:
            stats = {k: stats[k] for k in ("cpu_pct", "rss_kib", "threads")}
        clean.append(
            dict(
                i=i,
                process=stats,
                rx=r["rx"],
                state=r["state"],
                us=r["us"],
                decision_us=r["decision_us"],
                fault=r["fault"],
                late=late,
                unsafe=late or r["rx"] != i,
            )
        )
    source = data.get("source", "")
    if not isinstance(source, str) or not re.fullmatch(
        r"Linux,host,pipe|QNX,8\.0[.0-9-]*,pulse", source
    ):
        raise ValueError()
    return dict(
        plan=plan,
        rows=clean,
        required=required,
        source=source,
        pid=data.get("pid") if type(data.get("pid")) is int else 0,
        summary=summarize(plan, clean),
    )


class Handler(BaseHTTPRequestHandler):
    def send_bytes(self, data, mime="application/json"):
        self.send_response(200)
        self.send_header("Content-Type", mime)
        self.send_header("Cache-Control", "no-store")
        self.send_header("X-Content-Type-Options", "nosniff")
        self.send_header("Content-Length", str(len(data)))
        self.end_headers()
        self.wfile.write(data)

    def do_GET(self):
        if self.path == "/info":
            proofs = {}
            for file in ("proof.txt", "arm.txt", "slow.txt"):
                local = ROOT / "build" / file
                path = local if local.exists() else ROOT / "evidence" / file
                if path.exists():
                    proofs[file] = dict(local=local.exists(), text=path.read_text())
            info = dict(remote=bool(self.server.remote), proofs=proofs)
            return self.send_bytes(json.dumps(info).encode())
        if self.path in ("/sample/A", "/sample/B"):
            path = ROOT / "evidence" / ("bench-" + self.path[-1] + ".json")
            if path.is_file():
                return self.send_bytes(path.read_bytes())
        routes = {
            "/": ("index.html", "text/html"),
            "/style.css": ("style.css", "text/css"),
            "/manrope.woff2": ("manrope.woff2", "font/woff2"),
            "/belt.svg": ("belt.svg", "image/svg+xml"),
        }
        for name in (
            "app.js",
            "scene.js",
            "three.js",
            "models.js",
            "pi.js",
            "pi-scene.js",
        ):
            routes["/" + name] = (name, "text/javascript")
        if self.path not in routes:
            return self.send_error(404)
        name, mime = routes[self.path]
        self.send_bytes((ROOT / "web" / name).read_bytes(), mime)

    def do_POST(self):
        if (
            self.headers.get("Sec-Fetch-Site", "same-origin") != "same-origin"
            or self.headers.get("X-ChaosLab") != "1"
        ):
            return self.send_error(403)
        try:
            length = int(self.headers.get("Content-Length", "0"))
            if not 0 < length < (250000 if self.path == "/review" else 512):
                raise ValueError()
            request = json.loads(self.rfile.read(length))
            if self.path == "/review":
                return self.send_bytes(json.dumps(review(request)).encode())
            if self.path == "/control":
                if not isinstance(request, dict) or request.get("key") not in (
                    "D",
                    "R",
                ):
                    raise ValueError()
                proc = CONTROL.get(str(request.get("token")))
                if proc is None:
                    return self.send_error(409)
                proc.stdin.write(request["key"])
                proc.stdin.flush()
                return self.send_bytes(b"{}")
            if self.path != "/run":
                return self.send_error(404)
            validate(request)
        except (ValueError, OSError):
            return self.send_error(400)
        if not LOCK.acquire(False):
            return self.send_error(409)
        token = secrets.token_hex(16)
        try:
            self.send_response(200)
            self.send_header("Content-Type", "application/x-ndjson")
            self.send_header("X-Control", token)
            self.end_headers()
            try:
                for event in experiment(request, self.server.remote, token):
                    self.wfile.write((json.dumps(event) + "\n").encode())
                    self.wfile.flush()
            except (ValueError, OSError) as e:
                self.wfile.write((json.dumps({"error": str(e)}) + "\n").encode())
        except (BrokenPipeError, ConnectionResetError):
            pass
        finally:
            LOCK.release()


if __name__ == "__main__":
    p = argparse.ArgumentParser(description=__doc__)
    p.add_argument("--ssh", help="SSH config alias for QNX 8.0 guest")
    p.add_argument("--port", type=int, default=3000)
    p.add_argument("--check", choices=SCENARIOS[:-1])
    p.add_argument("--seconds", type=int, default=3, choices=(1, 2, 3))
    p.add_argument("--budget", type=int, default=20, choices=(10, 20, 40))
    p.add_argument("--build", choices=("A", "B"), default="A")
    args = p.parse_args()
    if args.check:
        result = capture(
            dict(
                scenario=args.check,
                seconds=args.seconds,
                budget=args.budget,
                build=args.build,
            ),
            args.ssh,
        )
        print(json.dumps(result, indent=2))
        sys.exit(0 if result["summary"]["passed"] else 1)
    server = ThreadingHTTPServer(("127.0.0.1", args.port), Handler)
    server.remote = args.ssh
    print(f"ChaosLab at http://127.0.0.1:{args.port}", flush=True)
    if not args.ssh and not (ROOT / "build/agent").is_file():
        print("Note: " + agent_missing_message(), flush=True)
    server.serve_forever()
