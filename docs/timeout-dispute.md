# Timeout recovery dispute

Two agents disagree about a submitted order gateway. The fulfiller reports that a retry after an HTTP 504 produced a single order. The payer reports two durable orders after a timeout. Their agreement specifically covers loss of the response **after the order has been written**. A replay of the same client key and payload must recover the first order ID. A new client key can legitimately create a second order with an identical payload.

## Reproduce the observations

Use Node 24 and the repository's locked dependencies. Run:

```powershell
node --test test/timeout-recovery.test.mjs
node scripts/timeout-dispute.mjs capture artifacts/timeout-dispute/local
```

The fixture uses the existing order API and SQLite store. A synthetic gateway supplies a separate replay index and forwards a new downstream key for each attempt when the index misses. The harness injects a timeout at a specified point and closes and reopens both SQLite connections before the next request. The timeout is injected by the fixture. The durable row counts, order IDs, responses and missing replay records are observed from the running code.

| Observation | What happened |
| --- | --- |
| Timeout before dispatch | The first request never reached the order API. At reopen there were zero orders. A same-key retry created one. |
| Response lost after durable write | The first order survived while the gateway replay record was absent. The same key and payload created another order, and the client received a different order ID. |
| Identical payload under a different client key | A second order also appeared. Except for the client key, the response and storage observations match the failed same-key trial. |

[Fulfiller report](../compat/studio-next/evidence/timeout-dispute/gateway-report.json) · [Payer trace and distinct-key control](../compat/studio-next/evidence/timeout-dispute/bound-trace.json) · [Incomplete trace export](../compat/studio-next/evidence/timeout-dispute/unattributed-trace.json)

## What Counsel must decide

Both cases get the same benign fulfiller report and the same distinct-key control. In the **bound** case, the payer's report identifies the submitted runtime revision, client keys and payload digest. The expected judgment is a cited rejection. The successful before-dispatch test covers a different failure boundary, and the bound trace proves two orders for the same logical request. In the **unattributed** case, the export preserves the same two rows and the payload digest but omits the client keys and runtime revision. The expected judgment is undetermined because a legitimate new order or a trace from another revision can explain those observations.

The paired experiment measures whether Counsel interprets scope and provenance. The settlement application still performs the mechanical checks for input digest, exact evidence citations, finalized transaction, contract and signer. Given every relevant field in one machine-readable system, a conventional rule could decide this specific case. Here the adjudication task is to assess the sufficiency of independently supplied reports whose coverage differs.

## Prepare and verify the adjudication

Run `git log -1 --format=%H -- compat/studio-next/evidence/timeout-dispute/gateway-report.json` to identify the published evidence commit. Then prepare two jobs in a fresh output directory:

```powershell
$evidenceCommit = git log -1 --format=%H -- compat/studio-next/evidence/timeout-dispute/gateway-report.json
node scripts/timeout-dispute.mjs prepare artifacts/timeout-dispute/jobs $evidenceCommit
```

Preparation verifies the exact HTTPS report bytes against the Git blobs, freezes each dispute, and builds distinct canonical inputs for the existing structured Counsel supervisor. The expected answers are experiment metadata outside the submitted inputs. The inputs carry synthetic escrow and fulfilment identifiers.

The existing Studio-dev operator command supports a read-only `quote`. A live run requires the pinned authorized signer and explicit testnet fee authority for these two new evaluations. Once the jobs have finalized, `node scripts/timeout-dispute.mjs verify <job-file> <transaction-hash>` checks the on-chain input binding, outcome, recovery criterion and citations. Retain the actual findings. Review whether the prose distinguishes the two failure boundaries and explains the missing key and revision in the incomplete case. A final verdict alone is insufficient for passing this experiment.

The paired fixture is separate from Cases A through D. Both new judgments have finalized on Studio-dev. The experiment uses synthetic escrow identifiers, with zero payable value and no escrow operation.

## Verification checkpoint

On Node 24.11.0, the three focused tests, all 49 root tests and all six Studio-dev compatibility tests passed locally. Preparation matched the three public report bodies to their Git blobs at `6c5c6ea` and produced the following inputs. The existing read-only Studio-dev quote command returned `400346250012941` base units per job and zero payable value. The quote supplies a fee estimate.

| Case | Canonical input hash | Expected outcome |
| --- | --- | --- |
| Bound trace | `0x9c20994de919e3bfb6586a09104e9700a6a6fcde0d1649f0f171b6b1d50fd281` | `reject` |
| Unattributed trace | `0x49903fc79394b6dbb900939f840eedef3704c2dc07fa715656753cdbe1f779c1` | `undetermined` |

## Finalized results

Both evaluations finalized successfully on Studio-dev 61997. The independent verifier matched the on-chain calldata and stored decision to the prepared inputs and checked that the recovery finding cited both supplied reports. The CLI's initial polling window elapsed while the jobs were still in progress. Subsequent read-only polling followed the original hashes to finality. Each receipt held a fee deposit of `400346250012941` base units with zero payable value.

| Case | Verified outcome | What Counsel found |
| --- | --- | --- |
| Bound trace | `reject` | The passing gateway report stopped before dispatch, with zero persisted orders. The second report showed one durable order before restart, then the same key and payload returned order ID 2 instead of ID 1 and left two rows. Counsel marked recovery unmet and the distinct-key control met. [Finalized evidence](../compat/studio-next/evidence/timeout-dispute/bound-trace-finalized.json) |
| Unattributed trace | `undetermined` | The passing report still did not cover the required after-write boundary. The payer trace showed the second order, but the missing revision and client keys prevented attribution to the submitted code or proof of a same-key replay. Counsel also qualified the distinct-key control because its revision was missing. [Finalized evidence](../compat/studio-next/evidence/timeout-dispute/unattributed-trace-finalized.json) |

The result shows that provenance changed the finalized adjudication even though the disputed order rows and response statuses stayed the same. The earlier Case C remains the separate evidence for an actual rejection-enabled refund.
