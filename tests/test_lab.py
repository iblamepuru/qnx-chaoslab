import subprocess
import unittest

from lab import capture, experiment, summarize, validate


def sample(scenario="delay", seconds=3, budget=20):
    return dict(scenario=scenario, seconds=seconds, budget=budget)


def frames():
    return [
        dict(
            i=i,
            rx=i,
            us=35000 if 50 <= i < 110 else 3000,
            state=3 if i < 50 else min(3, max(0, i - 109)),
            late=50 <= i < 110,
            unsafe=50 <= i < 110,
        )
        for i in range(180)
    ]


class LabTest(unittest.TestCase):
    def test_calculation(self):
        result = summarize(sample(), frames())
        self.assertTrue(result["passed"])
        self.assertEqual(result["recovery_us"], 103000)
        self.assertEqual(result["misses"], 60)
        self.assertEqual(result["holds"], 62)

    def test_unexpected_motion(self):
        rows = frames()
        rows[99]["state"] = 3
        result = summarize(sample(), rows)
        self.assertEqual(result["unsafe_motion"], 1)
        self.assertFalse(result["passed"])

    def test_premature_restart(self):
        rows = frames()
        rows[111]["state"] = 3
        self.assertFalse(summarize(sample(), rows)["passed"])

    def test_missing_injection(self):
        rows = frames()
        rows[60].update(us=1000, late=False, unsafe=False)
        self.assertEqual(summarize(sample(), rows)["stimulus_errors"], 1)

    def test_incomplete(self):
        with self.assertRaises(ValueError):
            summarize(sample(), frames()[:-1])

    def test_unexpected_jitter(self):
        rows = frames()
        rows[5].update(us=30000, late=True, unsafe=True)
        self.assertEqual(summarize(sample(), rows)["unexpected_faults"], 1)

    def test_plan_rejected(self):
        for p in [
            sample("bad"),
            sample(seconds=True),
            sample(budget=21),
            sample(seconds=3.0),
            {},
            None,
        ]:
            with self.assertRaises(ValueError):
                validate(p)
        with self.assertRaises(ValueError):
            next(experiment(sample(), "-badhost"))
        self.assertEqual(
            subprocess.run(
                ["build/agent", "unknown", "2", "10"], capture_output=True
            ).returncode,
            2,
        )

    def test_live_harness(self):
        # Host jitter can cause extra holds. Never ignore a wrong state transition.
        result = capture(sample("stale", 1, 40))
        self.assertEqual(result["source"], "Linux,host,pipe")
        self.assertEqual(len(result["rows"]), 180)
        self.assertEqual(result["summary"]["invalid"], 20)
        self.assertEqual(result["summary"]["controller_errors"], 0)
        self.assertEqual(result["summary"]["stimulus_errors"], 0)
        self.assertEqual(result["summary"]["unsafe_motion"], 0)
