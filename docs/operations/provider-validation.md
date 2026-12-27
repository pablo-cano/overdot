# Optional live model validation

A local build and a successful catalog lookup cannot establish live model behavior, cost or availability. This optional check sends data outside the installation.

If the owner separately authorizes an exact paid probe, use a fresh isolated Community installation and one dedicated restricted-budget vendor key. Follow the [provider configuration](community.md), set that provider's credential only, enable only the one reviewed model and grant only the synthetic probe account access. Catalog discovery is itself an external operation: include that separately in the authorization. Never use a general development key or send account data, attached files, project excerpts, URLs, or external tools. Disable public search. Use a fresh project-free conversation or manual task with only this provider and reviewed model.

Check the approved model identifier, supported effort, response format, stream completion and reported usage against the current provider configuration.

Before creating the turn, reserve the exact approved attempt in a new private host file, using exclusive creation; note provider, model, install identity, time, expected mode, approved cap and the synthetic request ID. Keep the marker and do not start if it already exists. Vendor or organization limits, request rate and approved spend must be enforced independently; the application bounds requests and output but is not a pricing engine. If the approval requires exact dispatch/token caps stricter than the standard runtime (up to two model requests per phase), do not use this UI procedure until a stricter independent cap is in place.

Run only the selected vendor, with a synthetic text prompt such as “Reply with a short greeting. Do not call tools.” Record counts and usage returned by the product/vendor, not prompts, hidden reasoning, responses with account data, account IDs, or secrets. Do not mark the provider live-verified unless a response and its provenance were actually observed. An uncertain dispatch, interrupted stream, or empty output is not evidence; do not retry or replace the run with fixture output. Revoke the grant, stop the test installation, unmount/revoke the dedicated key, and retain the marker and sanitized evidence. Validation of one vendor does not clear the others, research egress, coding, or hosted deployment.

## Offline transport checks

Run `node --import tsx --test scripts/provider-contracts.test.mjs deployment/desktop/openrouter.test.mjs` with the locked dependencies. These tests inject synthetic streams into each generation adapter and check failure classification, partial output and switching. Run `node --import tsx scripts/reliability.mjs` for tool interruption and database recovery. A truncated stream must fail without a second request. A successful tool call can still require a follow-up model request within the same budget.

These fixtures exercise the application protocol only. They cannot establish account permissions, model accuracy, speech recognition, real usage or latency.

## 0.9.28 · Sequential text probe

Only after the separate authorization and vendor limits above, set a dedicated OVERDOT_PROBE_KEY and OVERDOT_PROBE_APPROVAL equal to the exact provider/model pair. Use a new absolute reservation path outside the installation. Keep the marker even after interruption.

```sh
node --import tsx scripts/provider-probe.mjs PROVIDER MODEL MARKER REQUESTS OUTPUT_TOKENS MAX_USD_PER_MILLION MAX_ESTIMATED_USD
```

One to three sequential synthetic calls, 16–512 requested output tokens per call, one minute overall. The estimate uses the supplied higher rate for both directions, a 12,000-token input allowance and a separate 12,000-byte body guard. Neither estimate guarantees vendor tokenization or fees. Unknown usage or an unsupported wire format stops the probe. No fallback or automatic repeat follows errors. A matching greeting tests text transport only.
