# Handover v2 readiness review

## Current verification

The testnet release is finalized and ready for demo-video preparation. PR 1 merged at `665dda59b42c490350c3ed4c50b5566e15bc1a57`, and all 11 served assets match main. The [readiness report](final-readiness.md) links each material proof: 144 hosted browser passes, clean full dependency audits, fresh direct payout, disputed approval, protected indeterminate review, new hosted rejected refund and actual-expiry reclaim. The new rejected refund passed the full independent replay at revision 22 and returned exactly 1 test USDC to the payer.

The evidence archive preserves exact frozen hashes where original GitHub URLs return 404. Current asset identity and protected historical digests are retained. Fresh GitHub Actions remain disabled for the owner, so retained CI and local results are distinguished. A later Windows browser run had one axe-analysis timeout; its isolated rerun passed. The video is the next task after release sign-off.

## Historical initial review

The following review records the earlier incomplete state and is superseded by the current verification above.

Reviewed on 28 November 2026 against `Agent_Work_Agreements_Fair_Payment_Settlement_Handover_v2.docx`, SHA-256 `84d5fdaec11fbbbca93e8b9a718b8855f198c04cc26f61538dae7df8705e30a4`.

**Verdict: final sign-off is not yet supported.** The document is an implementation specification, not a completion certificate. Existing live outcomes and passing tests establish substantial implementation, but do not close the outstanding hosted verification and release records below.

| Area | Verified position | Remaining gate |
| --- | --- | --- |
| Agreements, authentication and exact-version acceptance | Implemented, with integration coverage and historical hosted signed records. | Preserve existing records during final verification. |
| Dashboard and wallet connector, section 7 | Pages `c52c03b6` serves the corrected modal. All 144 hosted browser cases pass with zero skips, failures or flaky cases. Headed keyboard and accessibility-tree checks pass at three widths. [Browser proof](finalization-browser-results.json), [keyboard proof](finalization-accessibility.json). | No current frontend gate. Earlier failed Windows attempts remain retained; no new Narrator listening pass is claimed. |
| Deterministic idempotency evidence, section 2 | Successful and deficient fixtures, pinned source, raw results and reproducible commands are retained. New public PR/CI evidence exists. | Confirm the new evidence package is frozen into the new hosted disputed case and used in its verified decision. New evidence does not repair the missing historical PR retroactively. |
| NLA and Alkahest payments, sections 11 and 14 | Historical disputed approval, isolated rejected-case refund, protected indeterminate state and a fresh hosted direct payment have independent live proofs. | Complete and independently verify the new hosted rejection/refund. Its isolated predecessor alone does not prove the current hosted path. |
| Expiry reclaim | Distinct hosted case `c8ac5dfc-1399-4434-a066-86f0f6086040` reached revision 9 `refunded`. The independent replay verifies both signatures, three receipts, actual expiry, revocation and exactly 1,000,000 units returned to its payer. [Full replay](../compat/studio-next/evidence/handover-expiry-verified.json). | Complete. Preserve the original journals and receipts. |
| Penumbra and Counsel | The new hosted case reached revision 16 `refund_ready` with finalized `NOT_FULFILLED`, and retains all three evidence items plus its opening and frozen commitments. The stricter verifier passed on the historical rejected case. | Replay the new hosted decision, frozen evidence and all Penumbra calls independently alongside the final refund. |
| Dependency security | All three full dependency audits, including development dependencies, report zero vulnerabilities. Vulnerable Alkahest SDK tooling was replaced with a tested direct-Viem adapter and provenance-pinned ABIs. | Maintain the mandatory security CI gate. The old temporary Zod risk acceptance is historical and no longer describes the current lockfiles. |
| Deployment and CI, sections 15 and 17 | Pages `c52c03b6` matches source `0709f78` for all seven files at both public URLs. Worker `e75d8b3e-b6c9-42b5-b6dd-b8d10ab90f32` remains at 100 percent. Current branch CI and hosted run `46137434850` pass. [Asset proof](finalization-release-assets.json). | Repeat protected-record verification after the live run; finish release reconciliation. PR 1 remains open and draft. |
| Final definition of done, section 19 | Core lifecycle evidence exists. | Finish the preceding verification, publish a consistent final evidence index and present the owner-facing demonstration. The demo video is deliberately deferred. |

The historical `requirements-traceability.md`, `release-matrix.md` and `requirements-closure.md` contain older deployment identifiers, test totals and security dispositions. Their historical observations must be preserved, but their latest-status statements need reconciliation before final sign-off. Do not cite the historical 39/42 tally as a current complete audit.

Current evidence and operation handles are indexed in `docs/finalization-progress.md` and the untracked runtime checkpoint under `artifacts/finalization/`. Process handles indicate work in progress, not successful outcomes. Resume durable transaction journals rather than submitting replacement transactions after timeouts.
