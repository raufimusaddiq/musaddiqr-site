# Check the purchase rule independently

A bank email and a paper receipt can document the same coffee. The reviewer decides which purchase ID belongs to each record. The ledger sums each ID once. A different amount for the same ID requires a review.

This test links the same `native/ledger.blood` used by the portfolio. For each batch size from 1 to 256 identical emails, it checks three receipt cases: same purchase, different purchase and conflicting amount. It is a local expense reconciliation example. It does not send payments or claim to validate a payment provider.

From `web/`, run:

```sh
mkdir -p .replay
cp replay/*.blood ../native/ledger.blood .replay/
cd .replay
blood test --release
blood build reef --release --opt 3 --target wasm32-unknown-unknown --emit cdylib -o check.wasm
```

With the Wasmtime CLI available, vary the copies, purchase ID choice and amount conflict:

```sh
# 100 email copies plus a matching receipt: 68000
wasmtime run --invoke repeat_email check.wasm 100 0 0
# Same amount but a separate purchase: 136000
wasmtime run --invoke repeat_email check.wasm 100 1 0
# Same ID with a conflicting amount: -1 (review)
wasmtime run --invoke repeat_email check.wasm 100 0 1
```

The exported `repeat_email` function exists only in this test build. The interactive preview presents the two purchase choices. It uses the same ledger code without exposing a batch-size control.
