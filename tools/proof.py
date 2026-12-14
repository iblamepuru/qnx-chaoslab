"""Validate the actual archive member and record reproducible build evidence."""

import hashlib
import subprocess
import sys
from pathlib import Path


def read(*args):
    return subprocess.check_output(args, text=True).strip()


variant = sys.argv[1] if len(sys.argv) > 1 else "controller"
target = "aarch64-unknown-qnx" if variant == "arm" else "x86_64-pc-qnx"
machine = "AArch64" if variant == "arm" else "X86-64"
extra = " --features extra-check --target-dir target/compare" if variant == "slow" else ""
archive = (
    Path("target/compare" if variant == "slow" else "target")
    / target
    / "release/libchaoslab.a"
)
obj = next(
    m for m in read("ar", "t", archive).splitlines() if m.startswith("chaoslab-")
)
path = Path(f"build/{variant}.qnx.o")
path.parent.mkdir(exist_ok=True)
path.write_bytes(subprocess.check_output(["ar", "p", archive, obj]))
cfg = read("rustc", "--print", "cfg", "--target", target).splitlines()
header = read("readelf", "-h", path)
symbols = read("nm", "-g", path).splitlines()
required = ["T chaos_emit", "T chaos_step", "U MsgSendPulse"]
if (
    'target_os="qnx"' not in cfg
    or "REL (Relocatable file)" not in header
    or machine not in header
    or any(not any(s.endswith(r) for s in symbols) for r in required)
):
    raise SystemExit("QNX object validation failed")
lines = [
    read("rustc", "--version"),
    "cargo build --locked -Z build-std=core --target " + target + " --release" + extra,
    *[s for s in cfg if s.startswith(("target_os=", "target_arch="))],
    str(archive),
    obj,
    *[
        l.strip()
        for l in header.splitlines()
        if any(x in l for x in ("Class:", "Type:", "Machine:"))
    ],
    *[s.strip() for s in symbols if any(s.endswith(r) for r in required)],
    "Object SHA256 " + hashlib.sha256(path.read_bytes()).hexdigest(),
    "Object verified. Final SDK link and guest execution are separate steps.",
]
(
    Path("build/proof.txt") if variant == "controller" else Path(f"build/{variant}.txt")
).write_text("\n".join(lines) + "\n")
