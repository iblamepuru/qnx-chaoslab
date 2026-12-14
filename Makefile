QCC ?= qcc
RUST_SRC := src/lib.rs Cargo.lock Cargo.toml rust-toolchain.toml tools/proof.py
BUILD := cargo build --locked -Z build-std=core --release
CFLAGS := -std=c11 -O2 -Wall -Wextra -Werror -Wl,--gc-sections -pthread
.PHONY: host run test qnx-lib qnx proof compare pi-lib pi
host: build/agent

# Same integer calling convention. Discard unused QNX IPC on the Linux host.
build/agent: src/agent.c build/controller.qnx.o tools/verify_host.py
	$(CC) $(CFLAGS) $< build/controller.qnx.o -o $@
	python3 tools/verify_host.py build/controller.qnx.o $@

build/agent-b: src/agent.c build/slow.qnx.o tools/verify_host.py
	$(CC) $(CFLAGS) $< build/slow.qnx.o -o $@
	python3 tools/verify_host.py build/slow.qnx.o $@

build/controller.qnx.o: $(RUST_SRC)
	$(BUILD) --target x86_64-pc-qnx
	python3 tools/proof.py
	cp target/x86_64-pc-qnx/release/libchaoslab.a build/libchaoslab.a

build/slow.qnx.o: $(RUST_SRC)
	$(BUILD) --target x86_64-pc-qnx --features extra-check --target-dir target/compare
	python3 tools/proof.py slow

build/arm.qnx.o: $(RUST_SRC)
	$(BUILD) --target aarch64-unknown-qnx
	python3 tools/proof.py arm

qnx-lib: build/controller.qnx.o
pi-lib: build/arm.qnx.o
compare: host build/agent-b

proof: compare pi-lib
	cat build/proof.txt build/slow.txt build/arm.txt
	python3 tools/verify_host.py
	python3 tools/verify_host.py build/slow.qnx.o build/agent-b

qnx: qnx-lib
	$(QCC) -Vgcc_ntox86_64 -O2 -Wall src/agent.c build/libchaoslab.a -o build/chaos-agent
	file build/chaos-agent

pi: pi-lib
	$(QCC) -Vgcc_ntoaarch64le -O2 -Wall src/agent.c target/aarch64-unknown-qnx/release/libchaoslab.a -o build/chaos-agent-arm
	file build/chaos-agent-arm

run: compare
	python3 lab.py

test: compare
	cargo test --locked --features extra-check
	cargo test --locked
	python3 -m unittest discover -s tests -v
