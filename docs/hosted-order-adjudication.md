# Hosted order adjudication

The hosted reference order API is a Cloudflare Worker with a separate D1 database. It is the service chosen for this demonstration. It is not evidence about any other company's production order API.

## Agreement and evidence

The new adjudication-only case asks whether same-key simultaneous requests to the deployed reference API return one order ID and leave one persisted row, and whether the evidence identifies the hosted deployment and its authoritative D1 store. Agent B claims completion. Agent A disputes whether simultaneous client dispatch proves overlapping server execution. Both statements and the stated criteria are frozen in the [case job](../evidence/reference-orders/47075345145-adjudication-job.json).

The evidence is three public, commit-pinned records: the [hosted probe](../evidence/reference-orders/47075345145-probe.json), the [direct D1 count](../evidence/reference-orders/47075345145-d1-audit.json), and the [Worker source](../reference-orders/worker.mjs). The probe's five rounds each sent two same-key requests together, then a sequential retry and an authenticated database-backed lookup. The independent D1 query found one row for each of the five keys. [GitHub Actions run 47075345145](https://github.com/luch91/arkhai-work-agreements/actions/runs/47075345145) passed on the deployed source commit. The preparation script checked the run's commit, conclusion, each public byte stream and its SHA-256 hash before freezing the input.

## GenLayer decision

The [Studio-dev transaction](https://explorer-studio-dev.genlayer.com/tx/0xf5a20f384a78224a457e1b416c4becb71ce169c302991dcc079b3b64112321cb) finalized through the Counsel supervisor. Its [recorded decision](../evidence/reference-orders/47075345145-adjudication-result.json) is `approve`, with one cited `met` finding per criterion. The application maps the verified result to `FULFILLED`. The decision expressly limits the inference: simultaneous client dispatch does not prove that the two server executions overlapped, and the validator assessed the retained reports rather than inspecting the live database itself.

Run `node scripts/verify-hosted-order-adjudication.mjs evidence/reference-orders/47075345145-adjudication-job.json evidence/reference-orders/47075345145-adjudication-result.json` for a read-only replay. It refetches and hashes the three public records, verifies the finalized transaction and exact input, and maps the structured findings against the frozen criteria.

This case has no counterparty-signed funded agreement and uses synthetic escrow and fulfilment identifiers. It authorizes no payment and is separate from the previously funded rejection and refund case. If a future case needs payment, both parties must accept and fund that exact agreement, then attach its real escrow and fulfilment identifiers before adjudication. The application's existing `INDETERMINATE` path enters manual review without a release action; this adjudication did not exercise that path.
