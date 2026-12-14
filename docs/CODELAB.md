# Catch a one-cycle regression in a QNX 8.0 controller

**Time** — about ten minutes after setup. **Goal** — prove which controller bytes you are testing, trigger an on-time failure and turn a recovery limit into a CI check.

Use x86-64 Linux with the [host prerequisites](../README.md#quick-start-on-x86-64-linux). A QNX SDK is only needed for the optional native link.

## 1. Verify the build

From the repository root, run the following commands.

```sh
make proof
rustc --print cfg --target x86_64-pc-qnx | grep target_os
objdump -dr build/controller.qnx.o
readelf -h build/arm.qnx.o
```

Look for `target_os="qnx"`, the relocation for `MsgSendPulse` under `chaos_emit` and an AArch64 machine header in the second object. A relocatable object leaves the native pulse symbol for the QNX linker. The ELF architecture alone cannot establish a target OS.

Now inspect `chaos_step`. Its integer comparisons and return use no OS calls. Because this function shares the x86-64 C calling convention, the Linux linker can retain this section and discard the unused pulse code. Run `python3 tools/verify_host.py`. The verifier searches the linked executable for those exact function bytes.

## 2. Disconnect a live input

Run `make run` and open [the bench](http://127.0.0.1:3000). The initial example is a recording. Select **Start live demo**, then **Unplug sensor** while the test is running. The controller should hold the drive, the red ring should appear and the signal path should identify the missing message. Click **Reconnect sensor** or wait three seconds.

After the run, click **Missing · Stop** in the event timeline. Move the slider forward to **Input restored**. Use the right arrow twice. The controller must see three consecutive good inputs before it resumes. Each valid cycle is 50 ms apart. Three checks therefore require two full periods plus the decision latency of the third sample. A typical 5 ms last cycle means about 105 ms to recover.

**Checkpoint** — export JSON, then import it. Inspect the same cycle. ChaosLab recalculates pass and fail results from the frames. The timestamps measure software decisions from scheduled release. The animation visualizes these decisions.

### Follow the cable on a virtual Pi 4

Select **Implementation with Raspberry Pi** and click **Read sensor**. Drag to look at the board and choose **Reset view**. Click **Unplug sensor** and check that the plug detaches, the LED turns red and the wheel stops. Reconnect it. Count the two amber checks before the third fresh sample allows motion. The guide stretches the timing of recorded cycles 110–112 to make them visible.

Click **Start live test**, then **Unplug sensor** while the 15-second test is running. Wait for the automatic reconnection or choose **Reconnect sensor**. Select **Inspect test** when it finishes. Compare the actual timestamps with the slowed-down guide. The model follows software decisions. No sensor or GPIO is attached. For the AArch64 cross-build, run `make pi-lib` and inspect `build/arm.txt`.

## 3. Detect a fresh-looking failure

Choose **Stale data**, **3 s**, **20 ms**, **A** and run the test. At cycle 50, the sensor starts repeating sequence 49. Look for 60 invalid samples. An idle machine may record zero deadline misses. Timing alone misses this fault.

Try **Delay** with a 40 ms budget. The injected 35 ms workload can fit that deadline. Repeat stale data with the same budget. The sequence check still applies. If the machine is busy, inspect out-of-window faults before drawing conclusions.

## 4. Make a requirement executable

In another terminal inspect [drop.json](../test-scenarios/drop.json). Copy the plan into the build directory and tighten only its recovery limit.

```sh
python3 - <<'PY'
import json
from pathlib import Path
p = json.loads(Path('test-scenarios/drop.json').read_text())
p['limits']['recovery_ms'] = 90
Path('build/strict.json').write_text(json.dumps(p))
PY
./chaoslab run build/strict.json --out build/strict-report.json --junit build/strict.xml
echo $?
```

**Checkpoint** — expect exit 1 and SR-02 FAIL. Even a zero-duration third sample cannot fit two full 50 ms periods into 90 ms. The controller can correctly stop and still fail its timing contract.

## 5. Compare actual builds

Use the original 130 ms limit. Run each line individually because the second and third commands are expected to exit 1.

```sh
./chaoslab run test-scenarios/drop.json --build A --out build/a.json
./chaoslab run test-scenarios/drop.json --build B --out build/b.json
./chaoslab diff build/a.json build/b.json --html build/comparison.html
```

Open build/comparison.html. Build B uses [the extra-check feature](../src/lib.rs) and must wait for a fourth valid input. It adds a full period even if every message arrives on time. Check the executable hashes in the two JSON reports. The dashboard's **Run both builds** repeats this experiment with a fresh pair.

Use the [GitHub Actions example](../.github/workflows/verify.yml) to run the normal suite and retain JUnit reports. The default workflow tests build A. For bounded exploratory runs, use `./chaoslab monkey --minutes 1 --seed 8 --out build/campaign.json`. Reusing the seed repeats the stimuli. OS timings will vary.

## 6. Optional native comparison

Follow the [QEMU or board instructions](../README.md#optional-native-targets). Run `python3 lab.py --ssh qnx-lab --check stale > guest.json`. Verify QNX 8.0 and pulse transport in the source field. Compare the state sequence and invalid count first. Virtualization and scheduling change the latency distribution.

## Troubleshooting

- **Missing target or core** — run `rustup show active-toolchain` inside the repository and install the pinned nightly with rust-src. Check PATH for an older distribution compiler.
- **Wrong object format** — use GNU binutils and GCC on x86-64 Linux. The host bridge relies on that ABI.
- **No live 3D view** — enable WebGL 2 in a modern browser. The fallback drawing is static.
- **Extra misses** — inspect unexpected faults separately from state errors. A correct stop can coexist with a failed timing test. If 3D software rendering competes with the agent, compare another run on an idle host with hardware acceleration enabled and keep both reports.
- **Wrong agent identity** — deploy the current v2 agent and keep login banners off stdout. Verify the SSH alias with BatchMode enabled.
