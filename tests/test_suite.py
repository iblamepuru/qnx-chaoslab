import copy
import json
import tempfile
import unittest
from pathlib import Path
from xml.etree import ElementTree

from lab import review, validate
from runner import compare, junit, random_cases, suite


def bench(build):
    return json.loads(Path(f"evidence/bench-{build}.json").read_text())


class SuiteTest(unittest.TestCase):
    def test_actual_variant_regression(self):
        a, b = map(bench, "AB")
        self.assertNotEqual(a["sha256"], b["sha256"])
        for t in [a, b]:
            self.assertEqual(review(t)["summary"], t["summary"])
        result, failed = compare({"drop": a}, {"drop": b}, 20)
        self.assertTrue(failed)
        self.assertIn("REGRESSION", result[1])

    def test_missing_or_different_input_fails_comparison(self):
        a, b = map(bench, "AB")
        b["plan"]["budget"] = 10
        for cases in ({}, {"drop": b}):
            with self.assertRaises(ValueError):
                compare({"drop": a}, cases, 20)

    def test_junit_per_rule(self):
        with tempfile.TemporaryDirectory() as d:
            path = Path(d) / "test.xml"
            junit(
                {"a": bench("A"), "b": bench("B"), "agent": {"error": "offline"}}, path
            )
            root = ElementTree.parse(path).getroot()
            self.assertEqual(root.get("failures"), "1")
            self.assertEqual(root.get("errors"), "1")
            self.assertEqual(root.get("tests"), "13")

    def test_changed_limit(self):
        a = bench("A")
        a["plan"]["limits"] = {"recovery_ms": 90}
        self.assertEqual(review(a)["summary"]["rules"][1]["status"], "FAIL")

    def test_recompute_imported_results(self):
        b = bench("B")
        b["summary"]["passed"] = True
        self.assertFalse(review(b)["summary"]["passed"])
        b["rows"][0]["decision_us"] = -1
        with self.assertRaises(ValueError):
            review(b)

    def test_bad_limits(self):
        for bad in [
            {"stop_ms": True},
            {"invalid": 4},
            {"unexpected": -1},
            {"recovery_ms": 1001},
        ]:
            with self.assertRaises(ValueError):
                validate(dict(bench("A")["plan"], limits=bad))

    def test_seeded_trials(self):
        a = random_cases(65, 1)
        self.assertEqual(a, random_cases(65, 1))
        self.assertNotEqual(a, random_cases(66, 1))
        self.assertLessEqual(len(a) * 9, 60)
        for p in a.values():
            validate(p)
            self.assertNotIn(p["scenario"], ("baseline", "live"))

    def test_live_multiple_disconnects(self):
        trace = bench("A")
        trace["plan"]["scenario"] = "live"
        trace["rows"] += copy.deepcopy(trace["rows"][:120])
        state = 3
        for i, r in enumerate(trace["rows"]):
            lost = 40 <= i < 60 or 125 <= i < 145
            state = 0 if lost else min(3, state + 1)
            r.update(i=i, rx=-1 if lost else i, state=state, fault=lost)
        s = review(trace)["summary"]
        self.assertTrue(s["passed"])
        self.assertEqual(len([e for e in s["events"] if e["event"] == "restart"]), 2)
        self.assertEqual(s["invalid"], 40)

    def test_load_misses_fail_even_inside_window(self):
        trace = bench("A")
        trace["plan"]["scenario"] = "load"
        for r in trace["rows"]:
            r["rx"] = r["i"]
            if r["fault"]:
                r["us"] = r["decision_us"] = 30000
        s = review(trace)["summary"]
        self.assertFalse(s["passed"])
        self.assertEqual(s["rules"][-1]["status"], "FAIL")
        self.assertEqual(s["unexpected_faults"], 0)

    def test_inputs(self):
        self.assertEqual(
            set(suite(Path("test-scenarios"))),
            {"baseline", "drop", "stale", "delay", "load"},
        )
