# Hosted order adjudication

The hosted reference order API is a Cloudflare Worker with a separate D1 database. It is the service chosen for this demonstration. It is not evidence about any other company's production order API.

## Agreement and evidence

The new adjudication-only case asks whether same-key simultaneous requests to the deployed reference API return one order ID and leave one persisted row, and whether the evidence identifies the hosted deployment and its authoritative D1 store. Agent B claims completion. Agent A disputes whether simultaneous client dispatch proves overlapping server execution. Both statements and the stated criteria are frozen in the [case job](../evidence/reference-orders/47075345145-adjudication-job.json).

The evidence is three public, commit-pinned records: the [hosted probe](../evidence/reference-orders/47075345145-probe.json), the [direct D1 count](../evidence/reference-orders/47075345145-d1-audit.json), and the [Worker source](../reference-orders/worker.mjs). The probe's five rounds each sent two same-key requests together, then a sequential retry and an authenticated database-backed lookup. The independent D1 query found one row for each of the five keys. [GitHub Actions run 47075345145](https://github.com/luch91/arkhai-work-agreements/actions/runs/47075345145) passed on the deployed source commit. The preparation script checked the run's commit, conclusion, each public byte stream and its SHA-256 hash before freezing the input.

## GenLayer decision

The [Studio-dev transaction](https://explorer-studio-dev.genlayer.com/tx/0xf5a20f384a78224a457e1b416c4becb71ce169c302991dcc079b3b64112321cb) finalized through the Counsel supervisor. Its [recorded decision](../evidence/reference-orders/47075345145-adjudication-result.json) is `approve`, with one cited `met` finding per criterion. The application maps the verified result to `FULFILLED`. The decision expressly limits the inference: simultaneous client dispatch does not prove that the two server executions overlapped, and the validator assessed the retained reports rather than inspecting the live database itself.

Run `node scripts/verify-hosted-order-adjudication.mjs evidence/reference-orders/47075345145-adjudication-job.json evidence/reference-orders/47075345145-adjudication-result.json` for a read-only replay. It refetches and hashes the three public records, verifies the finalized transaction and exact input, and maps the structured findings against the frozen criteria.

This first case has no counterparty-signed funded agreement and uses synthetic escrow and fulfilment identifiers. It authorized no payment. The separate signed case below uses the same public proof with real testnet identifiers.

## Signed and funded hosted case

The payer and fulfiller signed agreement `18818732-167b-4d33-93f1-4d8766df7cbe`, version 1, with the two criteria above. The payer funded exactly 1 test USDC on Sepolia in [funding transaction](https://sepolia.etherscan.io/tx/0xacdbb28ac14d52db3af4e0657971dcbce8bcd58a9709dd94cec3ca704b621f6e), creating escrow UID `0xb58e4728224822d7e8e9fd6121ea104def358dc54ee3c0258933f7b07b6e19e6`. The fulfiller's [attestation](https://sepolia.etherscan.io/tx/0x681d98e4faaf1d5c2ae9645bd8dee1318e2fb80330299b604d10add6abdcdf2d) created fulfilment UID `0x42ba899cb62b97a7ba8dc92ef3617783a992b9174a19eab3364d400d3742b4e8`.

The fulfiller attached the commit-pinned probe, D1 audit and deployed Worker source. The payer objected that simultaneous client dispatch does not establish overlapping server execution. The fulfiller responded with the observed order IDs, persisted counts and stated timing limit. The [funded Counsel transaction](https://explorer-studio-dev.genlayer.com/tx/0xfda3c4c54675471c9297c9e2410aeda54281a1ceed88b69d939f4697d5d53f8e) finalized and produced `FULFILLED`, with one cited `met` finding per criterion. It explicitly retained the client timing and report provenance limits.

The oracle's [arbitration](https://sepolia.etherscan.io/tx/0x61047295bad6fca3bd0ff2fba6f2cf969c90c706e33f3a2fb0440705b7aec9ee) authorized release, and the fulfiller's [collection](https://sepolia.etherscan.io/tx/0x028d7e0d401adeb5f63dc05d5df4743fb188c39db3e4d0a1a2fe119691deded7) settled the escrow. The independent [settlement replay](../evidence/reference-orders/47075345145-funded-settlement.json) verified both signatures, all five finalized payment receipts, the exact bound Counsel input, three accessible evidence hashes and the fulfiller's test USDC balance increasing by exactly 1 USDC. The isolated agreement Worker recorded `settled` at revision 20. Replay with `node scripts/verify-phase-two-settlement.mjs hosted 18818732-167b-4d33-93f1-4d8766df7cbe` while the local case D1 journal is available.

The original arbitration transaction had an underpriced gas quote. A same-nonce replacement preserved its exact calldata and stayed below the authorized gas ceiling; the [recovery script](../scripts/replace-pending-hosted-payment.mjs) and [reconciliation script](../scripts/reconcile-hosted-payment-replacement.mjs) checked the mined replacement before updating the isolated reservation. The replay verifies the replacement receipt, not the dropped original hash.

The `INDETERMINATE` branch remains `manual_review` without a release reservation. The preparation code now admits a failed CI result or absent independent D1 audit for adjudication, rather than assuming the submitted fix passed; [focused tests](../test/hosted-proof-validation.test.mjs) cover those inputs. This funded run returned approval, so it does not itself demonstrate a live inconclusive result. All financial activity here used Sepolia test USDC and an isolated local agreement journal. The hosted order API is a deployed reference service, not another organization's production API.

The hosted reference implementation was pushed directly to the repository; this case has a commit-pinned source file and public Actions run, but no dedicated pull request for that implementation. The separate merged PR 1 covers the earlier dashboard and dependency work and is not presented as the order fix.
