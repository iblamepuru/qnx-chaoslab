//! Allocation-free controller shared by the Linux harness and QNX 8.0 target.
#![cfg_attr(not(test), no_std)]

#[cfg(not(test))]
#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! {
    extern "C" {
        fn abort() -> !;
    }
    unsafe { abort() }
}

// QNX 8.0 sys/neutrino.h: int MsgSendPulse(int, int, int, long).
// Use the caller's priority and a code reserved by the harness.
#[cfg(target_os = "qnx")]
#[no_mangle]
pub extern "C" fn chaos_emit(coid: i32, code: i32, sequence: i32) -> i32 {
    extern "C" {
        fn MsgSendPulse(coid: i32, priority: i32, code: i32, value: core::ffi::c_long) -> i32;
    }
    unsafe { MsgSendPulse(coid, -1, code, sequence.into()) }
}

// Build B deliberately adds a fourth validation cycle for regression testing.
const REQUIRED: u32 = if cfg!(feature = "extra-check") { 4 } else { 3 };
#[no_mangle]
pub extern "C" fn chaos_required() -> u32 {
    REQUIRED
}

// State counts consecutive good frames. A negative sequence denotes a missing pulse.
#[no_mangle]
pub extern "C" fn chaos_step(
    state: u32,
    expected: i32,
    received: i32,
    elapsed_us: u64,
    deadline_us: u64,
) -> u32 {
    if received < 0 || received != expected || elapsed_us > deadline_us {
        0
    } else {
        state.saturating_add(1).min(REQUIRED)
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn inclusive_deadline() {
        assert_eq!(chaos_step(REQUIRED, 1, 1, 20_000, 20_000), REQUIRED);
        assert_eq!(chaos_step(3, 1, 1, 20_001, 20_000), 0);
    }
    #[test]
    fn lost_stale_or_future() {
        for seq in [-1, 4, 6] {
            assert_eq!(chaos_step(3, 5, seq, 1, 20), 0);
        }
    }
    #[test]
    fn recovery_must_be_consecutive() {
        let mut state = 3;
        for (seq, want) in [
            (-1, 0),
            (1, 1),
            (1, 2),
            (0, 0),
            (1, 1),
            (1, 2),
            (1, 3),
            (1, REQUIRED),
        ] {
            state = chaos_step(state, 1, seq, 1, 20);
            assert_eq!(state, want);
        }
    }
}
