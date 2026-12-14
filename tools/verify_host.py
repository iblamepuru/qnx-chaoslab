"""Byte-compare the linked function against its relocation-free QNX section."""

import hashlib
import subprocess
import sys
import tempfile
from pathlib import Path


def section(file, name):
    with tempfile.TemporaryDirectory() as tmp:
        dst = Path(tmp) / "section"
        subprocess.run(
            ["objcopy", "--dump-section", f"{name}={dst}", file, f"{tmp}/copy"],
            check=True,
        )
        return dst.read_bytes()


obj, exe = sys.argv[1:] or ["build/controller.qnx.o", "build/agent"]
code = section(obj, ".text.chaos_step")
image = section(exe, ".text")
if not code or image.count(code) != 1:
    raise SystemExit("Linked controller differs from the QNX object")
print(f"Verified {len(code)} identical bytes of chaos_step in the Linux harness")
print("Function SHA256", hashlib.sha256(code).hexdigest())
