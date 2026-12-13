//! Standalone browser simulation. All money is integer rupiah.
#![no_std]

#[panic_handler]
fn panic(_: &core::panic::PanicInfo) -> ! { core::arch::wasm32::unreachable() }

#[no_mangle]
pub extern "C" fn ledger(same: bool) -> u32 {
    let evidence = [(1, 68_000), (if same { 1 } else { 2 }, 68_000)];
    let mut total = 0;
    let mut seen = 0;
    for (id, amount) in evidence {
        if seen & (1 << id) == 0 {
            total += amount;
            seen |= 1 << id;
        }
    }
    total
}
