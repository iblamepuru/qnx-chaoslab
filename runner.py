"""Suite, JUnit, and regression reports for ChaosLab."""

import argparse
import json
import random
import sys
import xml.etree.ElementTree as ET
from html import escape
from pathlib import Path

from lab import capture, validate


def suite(path):
    files = sorted(path.glob("*.json")) if path.is_dir() else [path]
    if not files:
        raise ValueError("No scenarios found")
    cases = {}
    for file in files:
        spec = json.loads(file.read_text())
        validate(spec)
        if spec["scenario"] == "live":
            raise ValueError("Manual disconnect requires a browser")
        cases[file.stem] = spec
    return cases


def random_cases(seed, minutes):
    # Only one agent at a time. Full trials occupy nine seconds each.
    rng = random.Random(seed)
    return {
        f"trial-{n:03}": dict(
            scenario=rng.choice(["delay", "drop", "stale", "load"]),
            seconds=rng.randint(1, 3),
            budget=20,
        )
        for n in range(minutes * 60 // 9)
    }


def junit(cases, filename):
    root = ET.Element("testsuite", name="ChaosLab")
    failed = skipped = errors = 0
    for name, t in cases.items():
        if "error" in t:
            case = ET.SubElement(root, "testcase", classname=name, name="agent")
            ET.SubElement(case, "error", message=t["error"])
            errors += 1
            continue
        for r in t["summary"]["rules"]:
            case = ET.SubElement(
                root, "testcase", classname=name, name=r["id"] + " " + r["name"]
            )
            msg = f"{r['value']} {r['unit']} (limit {r['limit']} {r['unit']})"
            if r["status"] == "FAIL":
                ET.SubElement(case, "failure", message=msg)
                failed += 1
            elif r["status"] == "SKIP":
                ET.SubElement(case, "skipped", message="No stop event")
                skipped += 1
            ET.SubElement(case, "system-out").text = msg
    root.attrib.update(
        tests=str(len(root)),
        failures=str(failed),
        skipped=str(skipped),
        errors=str(errors),
    )
    ET.indent(root)
    ET.ElementTree(root).write(filename, encoding="utf-8", xml_declaration=True)


def compare(a, b, threshold):
    if not a or a.keys() != b.keys():
        raise ValueError("Scenario sets differ")
    lines = []
    regression = False
    for key, first in a.items():
        second = b[key]
        if "error" in first or "error" in second:
            raise ValueError(f"Agent failure in {key}")
        plan = lambda t: {k: v for k, v in t["plan"].items() if k != "build"}
        if plan(first) != plan(second) or first["source"] != second["source"]:
            raise ValueError(f"Unmatched stimulus, rules or source in {key}")
        x, y = first["summary"], second["summary"]
        for metric in (
            "stop_us",
            "recovery_us",
            "p99_us",
            "misses",
            "invalid",
            "unsafe_motion",
        ):
            old, new = x[metric], y[metric]
            delta = (new / old - 1) * 100 if old and new is not None else None
            worse = (
                metric == "recovery_us"
                and old is not None
                and (new is None or (delta is not None and delta > threshold))
            )
            regression |= worse
            lines.append(
                [
                    key,
                    metric,
                    old,
                    new,
                    f"{delta:+.1f}%" if delta is not None else "—",
                    "REGRESSION" if worse else "",
                ]
            )
        regression |= not y["passed"]
        lines.append(
            [
                key,
                "rules",
                "PASS" if x["passed"] else "FAIL",
                "PASS" if y["passed"] else "FAIL",
                "",
                "FAIL" if not y["passed"] else "",
            ]
        )
    return lines, regression


def diff_report(args):
    a, b = (json.loads(p.read_text()) for p in [args.before, args.after])
    lines, fail = compare(a["cases"], b["cases"], args.threshold)
    title = f"ChaosLab · {a['build']} → {b['build']}"
    print(title)
    header = ["Test", "Metric", "Before", "After", "Change", "Result"]
    for row in [header] + lines:
        print("  ".join(f"{str(v):>12}" for v in row))
    if args.html:
        html = '<!doctype html><meta charset="utf-8"><title>ChaosLab diff</title><style>body{background:#0d1625;color:white;font:16px system-ui;margin:5%}table{border-collapse:collapse;width:100%}td{border-bottom:1px solid #33435a;padding:12px}tr:first-child{color:#65e5bd}tr.warn{color:#ff9696}</style>'
        html += f"<h1>{escape(title)}</h1><p>Recovery regression threshold +{args.threshold}% · Times in microseconds</p><table>"
        for row in [header] + lines:
            html += (
                '<tr class="'
                + ("warn" if row[-1] in ("FAIL", "REGRESSION") else "")
                + '">'
                + "".join(
                    "<td>" + escape(str(v if v is not None else "—")) + "</td>"
                    for v in row
                )
                + "</tr>"
            )
        args.html.write_text(html + "</table>")
    return int(fail)


def run(args):
    monkey = args.cmd == "monkey"
    cases = random_cases(args.seed, args.minutes) if monkey else suite(args.path)
    results = {}
    stats = {}
    for name, spec in cases.items():
        plan = dict(spec, build=args.build)
        print(name, plan["scenario"], flush=True)
        try:
            trace = capture(plan, args.ssh)
            results[name] = trace
            s = trace["summary"]
            for rule in s["rules"]:
                print(
                    f"  {rule['status']:4} {rule['id']} {rule['name']} {rule['value']} / {rule['limit']} {rule['unit']}"
                )
            record = stats.setdefault(
                plan["scenario"], dict(trials=0, failed=0, worst_recovery_us=0)
            )
            record["trials"] += 1
            record["failed"] += int(not s["passed"])
            record["worst_recovery_us"] = max(
                record["worst_recovery_us"], s["recovery_us"] or 0
            )
        except (ValueError, OSError) as e:
            results[name] = {"error": str(e)}
            print("  ERROR", e, file=sys.stderr)
    weakest = max(
        stats,
        key=lambda k: (
            stats[k]["failed"] / stats[k]["trials"],
            stats[k]["worst_recovery_us"],
        ),
        default=None,
    )
    report = dict(build=args.build, cases=results, by_fault=stats)
    if monkey:
        report.update(seed=args.seed, minutes=args.minutes, weakest_scenario=weakest)
        print("Highest failure rate, ties by slowest recovery:", weakest)
    args.out.write_text(json.dumps(report, indent=2) + "\n")
    if args.junit:
        junit(results, args.junit)
    return int(
        any("error" in r or not r["summary"]["passed"] for r in results.values())
    )


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    sub = parser.add_subparsers(dest="cmd", required=True)
    for cmd in ("run", "monkey"):
        p = sub.add_parser(cmd)
        if cmd == "run":
            p.add_argument("path", type=Path)
        else:
            p.add_argument(
                "--minutes", type=int, choices=range(1, 61), default=1, metavar="1..60"
            )
            p.add_argument("--seed", type=int, default=8)
        p.add_argument("--junit", type=Path)
        p.add_argument("--out", type=Path, default=Path("results.json"))
        p.add_argument("--build", choices=["A", "B"], default="A")
        p.add_argument("--ssh")
    d = sub.add_parser("diff")
    d.add_argument("before", type=Path)
    d.add_argument("after", type=Path)
    d.add_argument("--threshold", type=int, default=20)
    d.add_argument("--html", type=Path)
    args = parser.parse_args()
    try:
        return diff_report(args) if args.cmd == "diff" else run(args)
    except (KeyError, TypeError, ValueError, OSError) as e:
        print("ChaosLab:", e, file=sys.stderr)
        return 2
