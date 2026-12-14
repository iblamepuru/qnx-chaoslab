#                    ChaosLab 3D   https://drive.google.com/file/d/1HMWQVDTVLVEgstduUa1bVAHJ4nJ6MAtJ/view?usp=sharing

**Fault injection and regression testing for QNX 8.0 controllers** · Developer Tooling & Host Tools

A warehouse robot loses its sensor. Does the controller stop in time? What if a firmware change adds just one cycle before restart? ChaosLab turns those questions into executable tests. Inspect the exact cycle in a 3D warehouse, replay a failure and use the same rules in CI.

[Watch the demo](docs/ChaosLab-demo.mp4) · [Captions](docs/ChaosLab.srt) · [Codelab](docs/CODELAB.md) · [Measurements](evidence/README.md) · [Evidence of QNX use](docs/SUBMISSION.md#evidence-of-qnx-use) · [Submission text](docs/SUBMISSION.md)

![Manual signal loss in the 3D warehouse](docs/dashboard.png)

## Quick start on x86-64 Linux

Use GNU Make, GCC, GNU binutils, Python 3.10+, [rustup](https://rustup.rs/) and a WebGL 2 browser. The first build downloads the pinned Rust toolchain, rust-src and dependencies for core. No Python packages, Node runtime, QNX license or SDK are required for the Linux test bench. JavaScript and font assets are local.

On Debian or Ubuntu, install missing tools.

```sh
sudo apt-get update
sudo apt-get install build-essential binutils python3 curl ca-certificates
# Only if rustup is missing
curl --proto '=https' --tlsv1.2 -sSf https://sh.rustup.rs | sh
. "$HOME/.cargo/env"
```

From this directory, run the following commands.

```sh
rustup toolchain install nightly-2026-11-01 --profile minimal --component rust-src
make proof       # x86-64 A, x86-64 B and AArch64 QNX objects
make test        # Rust, Python and a live Linux agent test
make run
```

Open [127.0.0.1:3000](http://127.0.0.1:3000). Stop with Ctrl+C. For another port, use `python3 lab.py --port 3001` after building. Optional model tests run with `node tests/models.mjs` on Node 18+.

### On Windows

Live tests use a Linux agent, so run ChaosLab inside WSL. In PowerShell as administrator, run `wsl --install -d Ubuntu` and restart. Open Ubuntu, then clone or copy the repository into your Linux home folder (for example `~/qnx-chaoslab`), not under `/mnt/c`, to avoid Windows line endings and slow builds. Follow the Linux quick start above, then open [127.0.0.1:3000](http://127.0.0.1:3000) in your Windows browser.

Running `python lab.py` directly on Windows still serves the recorded runs, Build comparison and the Raspberry Pi guide. Live tests explain that they need WSL.

## Try a Raspberry Pi 4 without hardware

Select **Implementation with Raspberry Pi** on the test bench or open the [3D walkthrough](http://127.0.0.1:3000/#raspberry-pi) while the server is running. Drag the model to turn it, scroll to zoom and use **Reset view** to return to the original angle.

![Virtual ultrasonic sensor, Raspberry Pi 4, indicator and motor driver](docs/raspberry-pi.png)

**Guided replay** uses five moments from the included [Linux trace](evidence/bench-A.json). Choose any step or unplug the virtual cable yourself. Red means the controller stopped the drive. Reconnecting starts two slow-motion amber checks. The third consecutive valid reading turns the LED green and restarts the wheel.

**Start live test** runs build A for 15 seconds with a 20 ms deadline and the standard 100 ms stop and 130 ms recovery limits. Click **Unplug sensor** during the test. Reconnect manually or let the cable reconnect after three seconds. Select **Inspect test** for the complete measured trace and JSON export. Host load can affect the result.

The diagram illustrates signal flow. The sensor, LED and motor are virtual. The live source is the Linux agent by default or the optional QNX agent over SSH. Both use loopback inputs. See the [native build steps](#optional-native-targets) for the AArch64 target. Physical I/O would require board-specific drivers and hardware validation.

### Portable walkthrough

To share just the guided 3D model, run `python3 tools/pi_offline.py`. Open `build/ChaosLab-Raspberry-Pi.html` in a current WebGL 2 browser. This single file contains the models, font, licenses and recorded readings. It works offline and omits the live-agent controls.

After `make compare` and generating the offline file, you can run the optional browser integration test with `python3 tests/pi_browser.py`. It requires the Playwright Python package and Chromium (`python3 -m pip install playwright` and `python3 -m playwright install chromium` in a virtual environment). It checks the offline guide, live disconnect, recovery, report export and direct link.

## A 90-second judging path

1. **Test bench** opens with a labeled, previously measured Linux trace. Drag the warehouse to orbit, scroll to zoom, or choose Follow or Top. Click **Start live demo**. During the 15-second run, click **Unplug sensor**. The agent suppresses its own loopback input. The robot stops, its scan fan goes dark and the signal path explains the decision. Reconnect manually or wait up to the selected 1–3 seconds. There is a 500 ms cooldown. New disconnects are blocked in the last 750 ms.
2. **Event timeline** lets you jump to the missing sample. Replay or use the slider and arrow keys. Motion, sensor state, process stats, chart cursor and event history follow the selected cycle. Rule verdicts always cover the complete run. Export JSON before leaving. Importing a v2 report recomputes the checks from the recorded rows. Imported data is unauthenticated.
3. **Stale data** repeats sequence 49 while normal work continues. Compare invalid samples with deadline misses. Use **Edit rules** to tighten recovery from 130 to 90 ms and rerun.
4. **Build comparison** opens two matching real Linux recordings. Click **Run both builds** to collect a new pair. A requires three healthy samples. B is an intentional regression compiled with the extra-check feature. Both binaries contain controller code extracted from QNX-target archives. See the [byte checks](evidence/verification.txt).
5. **Scheduling lab** contains separate educational models for priority inheritance, rate-monotonic utilization and queue admission. The timing diagrams come from discrete-event models. They do not change host or guest scheduling. The queue experiment only uses an in-memory list.

![Two controller variants compared](docs/comparison.png)

## Why QNX 8.0

[Rust's official QNX target table](https://doc.rust-lang.org/rustc/platform-support/nto-qnx.html) maps `x86_64-pc-qnx` and `aarch64-unknown-qnx` to QNX SDP 8.0+. The [Makefile](Makefile) builds [src/lib.rs](src/lib.rs) into no_std static libraries. The QNX-only `chaos_emit` references [MsgSendPulse](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/m/msgsendpulse.html). [tools/proof.py](tools/proof.py) checks compiler configuration, ELF machine, exports and the external pulse symbol.

The x86-64 Linux bridge links the integer-only, relocation-free controller section through the shared C calling convention. Unused pulse code is discarded. [tools/verify_host.py](tools/verify_host.py) searches the linked executable for the exact controller instruction bytes. This technique does not make arbitrary QNX programs executable on Linux.

The [C agent](src/agent.c) uses a pipe on Linux. On QNX it checks OS version, opens a private channel and side connection, sends a native pulse and receives it using [MsgReceivePulse](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.lib_ref/topic/m/msgreceivepulse.html). Input is a controlled loopback. Signal loss intentionally skips both calls. It models a known missing input rather than measuring a receive timeout.

**Verification scope** — both target architectures cross-compiled. Both x86-64 variants ran through the Linux harness. The final qcc link, QNX kernel calls, QEMU execution and physical hardware remain unverified. The 3D drive and sensor are simulated. This is a developer test bench with no certification or hard real-time guarantee.

## Reproducible CI

```sh
make compare
./chaoslab run test-scenarios/ --junit build/results.xml --out build/suite.json
./chaoslab run test-scenarios/drop.json --build A --out build/a.json
./chaoslab run test-scenarios/drop.json --build B --out build/b.json
./chaoslab diff build/a.json build/b.json --threshold 20 --html build/diff.html
./chaoslab monkey --minutes 1 --seed 8 --out build/random.json --junit build/random.xml
```

Build B and the diff above **intentionally exit 1** with default limits on a quiet host. Run each command independently. The runner validates all JSON plans, executes sequentially, records executable SHA-256 on Linux and emits one JUnit case per requirement. Agent failures produce error cases. Exit 0 means success, 1 means a failing gate or trial and 2 means a configuration or input error. The diff requires matched case names, plans and source, and fails for failed candidate checks or a recovery increase greater than the threshold. Compare like-for-like machines and repeat noisy results. The [GitHub Actions workflow](.github/workflows/verify.yml) builds both architectures, runs the A suite and retains artifacts even on failure.

Monkey mode schedules as many complete nine-second trials as fit in the requested 1–60 minute nominal window. Seed, chosen scenarios, limits, raw cycles and failure rates are saved. Faults are sequential and target only the agent. The weakest scenario is ranked by failure rate and then by worst recovery. Use `python3 lab.py --check stale > trace.json` for one dashboard-compatible report.

## Timing and requirements

A normal test has 180 cycles at 20 Hz. Cycle 50 begins a 1–3 second fault. The live test has 300 cycles. The agent uses absolute CLOCK_MONOTONIC releases. Latency is scheduled release through work and input receipt. Stop time is the first unsafe cycle's release through the controller decision. Recovery is the start of the uninterrupted valid sequence through the first enabled decision. Both report the worst occurrence. The command-to-agent delay and mechanical stopping time are outside these metrics. P99 uses nearest rank. A Linux process sample every five cycles shows CPU in single-core equivalents, resident memory and threads. QNX guest reports omit Linux process data.

| Plan | What changes |
| --- | --- |
| baseline | Nominal work takes 2–6 ms |
| delay | Nominal work takes 35 ms, over a 20 ms budget |
| drop | No message is sent or received |
| stale | Sequence 49 repeats |
| load | One bounded background pthread consumes CPU during the window |
| live | The browser can disconnect and reconnect the simulated sensor |

The JSON limits in [test-scenarios](test-scenarios/) set SR-01 maximum stop time, SR-02 recovery and SR-04 out-of-window faults. SR-03 prohibits motion on unsafe input. SR-05 checks the state machine independently and requires an enabled final state. SR-06 checks the injected stimulus against the trace. Timing checks are skipped if there is no stop. An unrecovered stop fails. During CPU load an agent delay may still be detected and held safely. SR-07 requires zero deadline misses in the [load plan](test-scenarios/load.json).

## Optional native targets

Use a licensed QNX SDP 8.0 installation with qcc and adjust its path below. For QEMU x86-64 use `-Vgcc_ntox86_64`. For an AArch64 QNX 8.0 board such as Raspberry Pi 4 use `-Vgcc_ntoaarch64le` and its matching BSP.

```sh
. "$HOME/qnx800/qnxsdp-env.sh"
make qnx    # build/chaos-agent, QEMU x86-64
make pi     # build/chaos-agent-arm, AArch64
```

For a new VM, in a separate terminal with the same SDP environment, run `mkdir -p ~/chaoslab-vm && cd ~/chaoslab-vm` then `mkqnximage --type=qemu --arch=x86_64 --run`. Follow the [QNX image guide](https://www.qnx.com/developers/docs/8.0/com.qnx.doc.neutrino.utilities/topic/m/mkqnximage.html) for virtualization and key-based SSH. Configure the SSH alias qnx-lab with the guest address, port and account. Verify its host key. Use a dedicated lab target with an executable /tmp.

```sh
ssh qnx-lab uname -a
ssh -oBatchMode=yes qnx-lab uname -r
scp -O build/chaos-agent qnx-lab:/tmp/chaos-agent
ssh qnx-lab chmod 700 /tmp/chaos-agent
python3 lab.py --ssh qnx-lab --check stale > guest.json
python3 lab.py --ssh qnx-lab
```

For the board substitute build/chaos-agent-arm as the scp source. The v2 transport verifies the QNX 8.0 header and accepts only build A over SSH. Measurements happen inside the agent. Blocked output can delay future cycles. The web server is loopback-only. No QNX SDK, BSP, CPU partition configuration or GPIO drivers are bundled. No physical outputs are controlled.

## License

[MIT](LICENSE) for ChaosLab. The original 3D models live in [web/scene.js](web/scene.js) and [web/pi-scene.js](web/pi-scene.js). Bundled Three.js r170 uses the [MIT license](web/THREE-LICENSE.txt), and Manrope uses the [SIL Open Font License](web/OFL.txt). The demo uses synthetic narration generated with Piper and the [LJ Speech voice](https://huggingface.co/rhasspy/piper-voices/tree/main/en/en_US/ljspeech/high).
