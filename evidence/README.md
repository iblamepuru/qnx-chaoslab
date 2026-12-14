# Reproducible results

## Recorded in the 3D demo

The agent ran on x86-64 Linux with a 20 ms deadline and a 50 ms period. Both trials used build A. They measured software response from the scheduled release. The agent used a pipe, a synthetic sensor and a simulated drive. These are single observations, not timing bounds.

| Report | Invalid inputs | Missed deadlines | Stop decision | Recovery | Unsafe motion |
| --- | ---: | ---: | ---: | ---: | ---: |
| [Manual disconnect](live-demo.json) | 60 | 0 | 2.749 ms | 105.646 ms | 0 cycles |
| [Stale sequence](stale-demo.json) | 60 | 0 | 6.172 ms | 105.183 ms | 0 cycles |

Import either JSON file in Run history to replay the frames. Each row includes cycle i, received sequence rx (−1 if missing), receipt latency us, decision_us, fault state and consecutive-valid-input state. Each run identifies the build, executable hash, PID and source. The simulated route advances by 0.08 phase units per enabled cycle. The scan field and robot are visual aids. No physical position or sensor range is measured.

## Two compiled builds

| Signal loss | Validation samples | Recovery | SR-02 at 130 ms |
| --- | ---: | ---: | --- |
| [Build A](bench-A.json) | 3 | 105.168 ms | PASS |
| [Build B](bench-B.json) | 4 | 155.064 ms | FAIL |

The dashboard pair shows a 47.4% regression. The [standalone CLI comparison](comparison.html) comes from a separate matched experiment and shows a 47.6% increase. [JUnit for the deliberate regression](expected-failure.xml) records the failed recovery requirement. The [normal suite](results.xml) covers five scenarios. In total, 27 checks passed, 4 timing checks were skipped because no stops occurred, and none failed.

[Build A](proof.txt) and [build B](slow.txt) target x86_64-pc-qnx. [AArch64](arm.txt) targets aarch64-unknown-qnx. Compare the [linked function hashes](verification.txt) with local output from make proof. Rust toolchain and build settings affect hashes. The SDK link and guest execution have not been verified.

## Historical runs

[Baseline](baseline-demo.json), [processing delay](delay-demo.json), [dropout](drop.json) and [loaded host](loaded-host.json) are earlier v1 traces with different timing fields and criteria. The old loaded run failed because concurrent encoding caused 16 unexpected deadline misses. These files are historical and cannot be imported into the v2 dashboard.
