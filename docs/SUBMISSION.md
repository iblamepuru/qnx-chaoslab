# ChaosLab 3D — How fast does the robot stop?

**Category** — Developer Tooling & Host Tools

## Elevator pitch

ChaosLab tests QNX 8.0 controller code on a Linux laptop. Disconnect a virtual sensor, rewind the 3D robot to the first bad cycle and make a safety requirement fail a CI build.

## What it does

A warehouse robot can receive a message every 50 milliseconds and still be acting on old data. ChaosLab tests both timing and freshness. The 3D robot stops on a late, stale or missing sample. A signal diagram follows the input through transport, validation and the drive decision. Scrubbing the timeline rewinds the robot, scan field, process measurements and event history together.

The **Implementation with Raspberry Pi** button opens a rotatable 3D Pi 4 bench. Unplug the virtual ultrasonic sensor to see the indicator turn red and the motor stop. A guided replay slows down the three readings that restart the drive. A second mode runs the compiled controller live and saves the result for cycle-by-cycle inspection.

Engineers can define limits, run repeatable scenarios in a browser or a CLI, export JSON and JUnit, and compare two builds. A bounded randomized campaign records its seed. A separate interactive lab illustrates priority inversion, rate-monotonic utilization and queue admission using educational models.

## What we measured

In the [live demo](ChaosLab-demo.mp4), the simulated sensor disconnected for three seconds. The Linux agent reported a stop decision 2.749 ms after the first missing sample's scheduled release. It restarted 105.646 ms after fresh samples resumed. A stale-data test caught 60 invalid inputs with zero deadline misses.

A deliberate controller change required four clean samples instead of three. In the dashboard's matched traces, recovery rose from 105.168 to 155.064 ms, a 47.4% regression. The extra cycle broke the 130 ms requirement. The runner reports the failed rule in JUnit and returns exit code 1.

## Evidence of QNX use

ChaosLab is a host-based developer tool for testing controller code built for QNX 8.0. Each item below names the file, function or output a reviewer can check.

**1. QNX-specific source code and APIs**

| Where | What it does |
| --- | --- |
| [src/agent.c](../src/agent.c) lines 25–50 (`#ifdef __QNXNTO__`) | Native QNX transport. `setup()` checks with `uname()` that the release is 8.0, then calls `ChannelCreate(_NTO_CHF_PRIVATE)` and `ConnectAttach(..., _NTO_SIDE_CHANNEL, ...)`. `exchange()` sends each sensor sample as a pulse and receives it with `MsgReceivePulse()`. `teardown()` calls `ConnectDetach()` and `ChannelDestroy()`. |
| [src/lib.rs](../src/lib.rs) lines 13–22 | `chaos_emit()` is compiled only for `target_os = "qnx"` and calls the QNX kernel API `MsgSendPulse()` (declared from `sys/neutrino.h`). |
| [src/lib.rs](../src/lib.rs) `chaos_step()` | The controller under test. The same function is built for QNX 8.0 and verified byte-for-byte inside the Linux harness (item 3). |

**2. QNX 8.0 toolchains and build files**

| Where | What it does |
| --- | --- |
| [Makefile](../Makefile) lines 17–28 | Builds the controller for Rust's QNX SDP 8.0 targets `x86_64-pc-qnx` (QEMU) and `aarch64-unknown-qnx` (Raspberry Pi 4 class boards). |
| [Makefile](../Makefile) lines 39–45, targets `qnx` and `pi` | Links the native agent with QNX `qcc -Vgcc_ntox86_64` and `qcc -Vgcc_ntoaarch64le`. |
| [.github/workflows/verify.yml](../.github/workflows/verify.yml) | CI builds and verifies both QNX targets on every push and keeps the objects as artifacts. |

**3. Output that verifies the QNX build**

Run `make proof`. [tools/proof.py](../tools/proof.py) fails unless each object reports `target_os="qnx"`, the expected ELF machine (X86-64 or AArch64), exported `chaos_step` and `chaos_emit`, and an undefined `MsgSendPulse` left for the QNX linker. The recorded output is in [evidence/proof.txt](../evidence/proof.txt), [evidence/slow.txt](../evidence/slow.txt) and [evidence/arm.txt](../evidence/arm.txt). Builds are reproducible: a clean rebuild with the pinned toolchain produces the same SHA-256 for all three objects. [tools/verify_host.py](../tools/verify_host.py) then confirms the Linux harness executes the identical 47 bytes of `chaos_step` ([evidence/verification.txt](../evidence/verification.txt)).

**4. Host functionality for deploying to and testing QNX 8.0 targets**

`python3 lab.py --ssh qnx-lab` runs the same tests against a QNX 8.0 guest or board. [lab.py](../lab.py) line 229 accepts only an agent that announces `QNX,8.0,...,pulse`, so a report cannot claim QNX unless it ran there. The README's [optional native targets](../README.md#optional-native-targets) section covers `mkqnximage`, `make qnx`, `make pi`, deployment and the guest command. The demo video shows the build evidence at 2:20 and summarises this section at 2:29.

**Scope.** Both QNX 8.0 architectures were cross-compiled and checked as above. The final `qcc` link and execution on a QNX 8.0 guest or board were not available to us and remain unverified. The demo runs the QNX-built controller code inside a Linux harness with virtual inputs and a simulated drive. No physical stopping time, kernel CPU guarantee or safety certification is claimed.

## How to try it

Follow the [host and target instructions](../README.md). Run `make proof`, `make test` and `make run`, then visit http://127.0.0.1:3000. Select **Start live demo**, then **Unplug sensor**. Open **Build comparison** to replay the regression.

The [codelab](CODELAB.md) shows how to reproduce the failure. This is an original developer tool. The upstream project and pull request fields do not apply.
