# Handover finalisation

The active assignment is to close the outstanding requirements in the v2 handover before preparing the demo video. Baseline document SHA-256: `84d5fdaec11fbbbca93e8b9a718b8855f198c04cc26f61538dae7df8705e30a4`. This log supplements historical closure evidence; it does not turn an isolated receipt or fixture into proof of a complete hosted product.

## Dependency remediation completed locally

On 28 November 2026, all three complete npm dependency trees reported zero vulnerabilities, including development dependencies. Root `alkahest-ts@0.7.2` was removed rather than downgraded or forced across its declared Zod range. The retained optional Abitype peer now resolves to Zod 4.6.7, which is within its supported range. The unused isolated GenLayer CLI was removed because no project command invokes it; this removes its vulnerable Vitest and Tinypool dependencies. The compatibility frontend now pins Vite 8.4.0.

The standalone settlement CLI remains available with its prior command syntax, signed acceptance checks, live chain checks, finality checks, predecessor receipt validation, operator role validation, per-action gas ceiling, single-write guard and durable submission journal. It uses a narrow direct-Viem operator adapter and ABI-only snapshots from the previously locked Alkahest 0.7.2 artefacts. The snapshots retain package source paths and original artefact digests. No new escrow protocol or contract deployment was introduced.

Validation completed: 54 root tests, six isolated Studio-dev compatibility tests, compatibility frontend production build, and `npm run check:security`. Added tests cover exact calldata for all six operator writes, equality with the hosted funding adapter, schema/UID/issuer validation and rejection of ambiguous or substituted attestation events. The original gas-cap and record-before-return test remains. Audit JSON is retained in `artifacts/finalization/`. CI now runs the three-tree security audit. Historical risk acceptance is superseded for the current lockfiles.

## Product work in progress

The dashboard now derives all eight required agreement categories from persisted records, provides category filtering and recent persisted event history, and shows evidence media type, submitter, timestamp, provenance and pinned commit. The dispute panel now exposes frozen/opening commitments, assessment job progress, Penumbra record IDs and results, network/contract/transaction references, Counsel input hash and prior decisions. The final Chromium run passed all 42 cases across desktop, tablet and mobile, including axe checks. Results: `artifacts/closure-dashboard-final/results.json`. Cross-engine and hosted release checks are still required.

The source and collector are pinned at `8c23adfb941da82c6d73c3311944338b60bbbfee`. The collector generated `app/public/evidence/idempotency-check.json`: five passing regression tests, 16 same-key requests in the successful concurrent case, and two persisted orders from the deliberately deficient two-worker case. The source files and harness digests, environment, timestamps, raw positive TAP log, negative observations and reproducible commands are retained. [Draft PR 1](https://github.com/luch91/arkhai-work-agreements/pull/1) supplies a genuine review record for the new implementation; it does not retroactively supply the missing historical PR. Exact-commit CI and published read-only evidence are pending.

## Remaining release gates

Subsequent validation passed 55 root tests. Check CI `46132472241`, Studio-dev compatibility CI `46132472234`, and full cross-engine browser CI `46132472204` all completed successfully for reviewed commit `46d4294e621fe2d0f3bb19095847bfb3c21bcd2a`. The new evidence snapshot verifies seven reproduced source files against that exact CI commit. Its PR/CI metadata is stored in `app/public/evidence/review-and-ci.json`.

The independent live replay of agreement `5ba9a475-b61a-45d5-914b-208742b8b409` passed at hosted revision 16, state `settled`. Collection `0x221bb94204c9cd222cf9e0a53c3247fbf23f17cb205487c04fd34ef3fd15ef50` transferred exactly 1,000,000 test USDC base units; the beneficiary balance moved from 2,000,000 to 3,000,000 in the collection block. All five original reserved intents and receipts plus the signed payer acceptance were independently replayed. Full evidence: `compat/studio-next/evidence/settlement-design-verified.json`.

1. Finish browser verification and visual inspection for the final dashboard, including Firefox/WebKit and manual assistive technology verification where required.
2. Recover or replace the missing historical PR, exact-commit CI and reproducible staging evidence with a complete new evidence package. Preserve historical immutable records.
3. Enable and prove a bounded hosted disputed-rejection/refund path and a newly permitted hosted assessment. Keep explicit signer, per-action fee caps and case authority.
4. Verify a distinct live expired-escrow reclaim with the original payer, exact token return and escrow revocation.
5. Publish the current frontend/backend through the existing Cloudflare projects, verify served bytes, binding/secret preservation and protected records, then rerun hosted checks.
6. Reconcile every v2 requirement and retain a clear readiness report. Only then report readiness for the owner-facing demo video; do not create the video during this finalisation assignment.

The goal remains active. This checkpoint is not final sign-off.

## Hosted finalisation checkpoint

Worker version `08ba7f72-07e7-44fa-8479-e6f2bbd3bea6` enabled the signed rejection-refund policy while preserving the existing resources, signer and fee ceilings. Pages deployment `1a2c799c` published the dashboard, wallet connector and read-only evidence package. Seven served assets were checked byte for byte against the local release. The four protected historical snapshots matched their before-release digests exactly.

The live expiry case is `c8ac5dfc-1399-4434-a066-86f0f6086040`, with journal prefix `handover-expiry-20261128`. The distinct hosted rejection case is `3bf23ef6-f60a-4e18-b664-53e664f18e69`, with journal prefix `handover-rejection-20261128`. Both use the existing dedicated wallets and one test USDC. The latter is the only newly authorised Studio-dev assessment ID in the explicit allowlist. Neither case is complete at this checkpoint. Keep the same journals and original hashes when resuming; do not create replacements.

The hosted rejection runner waits for any previous exact-amount token allowance to be consumed before reserving its approval. The expiry runner waits for real wall-clock expiry and verifies the exact payer return. Original submitted transactions are never replaced merely because a provider times out or finality is pending.

## Independent hosted checks on 28 November

[Browser run 46134840694](https://github.com/luch91/arkhai-work-agreements/actions/runs/46134840694) passed at source `539a6daa6372dc6f0a3f77ad2f3f937a7c800420`: 126 checkout cases with nine hosted-only skips, followed by all 135 hosted cases across Chromium, Firefox and WebKit. The separate Windows hosted attempt retained 98 passes, nine navigation failures and 28 cases not run after its overall timeout. Its Firefox errors included DNS and connection failures; it is retained as a failed attempt, not relabelled a pass. The independent Linux hosted run is the completed release proof.

All 55 root tests and the writing check passed again after the operator changed pending finality output from an assertion stack to an explicit `pending_finality` result with exit code 2. The recovery loop already recognises that exit code and keeps the original journal. No verification or authorisation condition was relaxed.

The four protected historical snapshots matched the original before-release SHA-256 digests again at `2026-11-28T10:22:33.921Z`. Worker version `e75d8b3e-b6c9-42b5-b6dd-b8d10ab90f32` metadata confirms the existing D1/R2 resources, both secret names, original oracle and fee ceilings, rejection-refund flag, and exactly the historical pilot plus new hosted rejection ID in its assessment allowlist. This is configuration verification, not proof that the new case has settled.

The expiry case's original funding transaction is `0x75a6da79aa26c98f7560b65ed6e6235e7103687a1c2d17b7d7d53e50ca6b046e`. The hosted rejection approval is `0x5f6b34714c858506e39e5f41e971e73853dd38cda604af33e14dd03354febce1` and its funding transaction is `0x45000fdf1b39c668e9a6f785edc351187489d090ffe59a00ce624f74700638a6`. These are tracked submissions; only the independent final verifier can close either financial gate.

## Published keyboard correction

A headed Chromium review found that backward traversal from the wallet modal could leave the document. The connector now wraps Tab and Shift+Tab between its visible enabled controls. Coverage includes both an empty connector and multiple detected wallets. CI for `3227128eef15d8660ea5d14dfda33a356e8f5818` passed root, isolated compatibility and the complete checkout browser matrix. A Windows run passed 17 of 18 targeted cases; the combined WebKit loading/recovery test reached its final navigation at the overall 45-second timeout. Splitting connector focus and agreement-error recovery into independent scenarios made both isolated WebKit checks pass without increasing their timeout. The full suite now contains 144 hosted cases, or 135 checkout cases plus nine hosted-only skips.

Pages deployment `c52c03b6` publishes the corrected connector from source `0709f78cd7d1a26d26e221784ea12914300ef49c`. [Release asset evidence](finalization-release-assets.json) proves all seven files match that commit byte for byte at both production and immutable deployment URLs. `scripts/verify-release-assets.mjs` reproduces this check and refuses uncommitted release bytes.

[Headed keyboard observations](finalization-accessibility.json) record Chromium 159.0.8154.6 at 1440, 768 and 390 pixels. All three preserve the modal's accessible name, visible focus, forward/backward focus containment, cancellation live region, and Escape focus restoration. The inert wallet rejects network switching; zero API requests occur afterwards. These observations are keyboard and platform-accessibility-tree evidence. They do not claim a new Narrator listening pass: the native automation helper was unavailable. Historical Narrator captures retain their original narrower release scope.

Hosted workflow `46137434850` verifies the new 144-case matrix against the corrected deployment. Its result must be inspected before declaring the hosted gate complete. The live expiry refund transaction is `0x36125a1a968139e7de14f30160bc1a950098f6ed62423a76321ff9542096e64b`, executed successfully at Sepolia block `12229564`; canonical finality and the independent full replay remain required.

## Completed expiry and hosted browser gates

Workflow `46137434850` completed successfully: 135 checkout passes with nine hosted-only skips, followed by 144 hosted passes with zero skips, failures or flaky cases. [Retained results](finalization-browser-results.json) bind the run to source `0709f78cd7d1a26d26e221784ea12914300ef49c`.

The independent expiry verifier passed against hosted revision 9 `refunded`. It verified both terms signatures, the original approval/funding/refund intents and receipts, canonical finality, the actual refund block timestamp after expiry, an unfulfilled revoked escrow and one refund event. The payer's balance changed from 15,000,000 to 16,000,000 USDC base units in the refund block. [Full replay](../compat/studio-next/evidence/handover-expiry-verified.json). No historical pilot escrow was used or changed.

The new hosted rejection funding job initially blocked with `The reserved payment no longer matches this state.` Independent comparison found every field equal, and 100 reconstructions using the deployment bundle produced the exact reserved calldata digest `0xd00e74c229db390ec28d2f3b74a6a390384e005f879fa1336aac75c5d02b77c5`. A guarded D1 update requeued only verification of that exact original hash, requiring the blocked error, null lease/receipt and absence of a verified funding event. It changed one job and preserved its intent, hash and attempt history. The unchanged production verifier then completed funding. The initial mismatch was not reproduced; no definitive cause is asserted. Local comparison and reset records remain in `artifacts/finalization/`.

The same hosted case subsequently verified fulfilment transaction `0xad75889a547ca9389a1a6fb2c22b9127f2f9c9694678bfd312d05e8e3d1cf0a2` and its assessment, recording revision 16 `refund_ready` with `NOT_FULFILLED`. The payer refund claim is `0x132c96317603bca0d171157714586df7deeda53eaa2b50b5732aec08518ba022`. This is not a completed refund until claim, oracle authorisation and collection all finalize and the independent hosted verifier passes.

The independent settlement verifier now records its source commit, Node version and verification time. Its rejection path re-fetches each frozen evidence item, checks its digest and exact manifest binding, reconstructs the Counsel demand and fulfilment fields, and checks all three Penumbra calls against their pinned address, authorised signer, exact arguments, finality and stored record. A read-only replay of historical isolated case `04e3ebcc-798e-4ddc-aa34-d6d3c626e795` passed these stronger checks at source `dc2b6d2307dc43588e07484a13f6aa2eb77f10b7`. [Retained historical replay](../compat/studio-next/evidence/handover-historical-rejection-reverified.json). That validates the verifier against a completed rejection; it does not substitute for completion of the distinct hosted case.

The payer's hosted refund claim finalized at Sepolia block `12229860`, binding claim UID `0xbf50b1e1f6a51546e46cb724db6cdbe629352f11adb91e9c2c0882397be428ea` to Counsel rejection `0x7de27ac9e47bdf12e0c10231524c8fafb16d9da12469db86e0c0ac8e8d1e633e`. Oracle authorisation `0xad94c3a341e6d0fbdef2080c28c2a1ad50b1da1b24d228590aab4cd3a2774fd2` executed successfully at block `12229950`; Worker persistence and the final payer refund remain pending. The runner now passes `--use-system-ca` explicitly to each Node child after intermittent issuer errors with the earlier environment-only configuration. Both RPC chain reads succeeded with the explicit flag, and all 55 root tests passed again. TLS verification remains enabled.

## CI availability checkpoint

GitHub accepted and passed Check `46144407049` and compatibility `46144407046` at source `7f3d21240c912673a1ca40a4b9b290ea80092171`. The browser run for that commit was cancelled. A fresh workflow dispatch for `08a0380a5d78bac8fcccb8c42adb3e62d9dd0cbf` was rejected with HTTP 422, `Actions has been disabled for this user.` The repository remains accessible with the owner's account, but no new CI pass is claimed for that documentation commit. The unchanged published frontend retains its complete 144-case hosted pass at `0709f78`, and a new source/served-byte check passed at `7f3d212`. Local root and isolated SDK verification pass. The current checkout browser matrix is being repeated locally; retain its actual outcome separately from the earlier hosted CI result.

At the subsequent publishing attempt, the owner API returned HTTP 401 `Bad credentials` and git push rejected the credential. Commit `ee2778a` therefore remained local; the user was asked to restore owner access. Do not claim a new remote commit or main merge until authenticated readback confirms it.

The hosted Worker later persisted `refund_authorised` for the original oracle transaction. The payer submitted the final refund `0x6f98f499b6c71900b64b141bf45bdc2aec7d49736dbd42d9afa504ab1a78e75c`, which executed successfully at Sepolia block `12230064`. Canonical finality, the exact token return and complete independent hosted replay remain pending. The local browser rerun reached WebKit with a timeout in the settled lifecycle case; its trace reached the axe analysis after the navigation and state assertions. Retain the failure without changing the earlier hosted pass or claiming a complete local pass.

## Hosted refund independently verified

The original runner completed successfully at hosted revision 22 `refunded`. [Full independent replay](../compat/studio-next/evidence/handover-hosted-rejection-verified.json) passed at source `ff1741a8f306f14ed6b76102cf614017afe0091c`: both terms signatures, all six original payment intents and finalized receipts, one verified event per step, Counsel rejection, canonical case and frozen evidence, all three Penumbra calls and stored records, escrow revocation and exact payer return. The payer balance increased from 16,000,000 to 17,000,000 USDC base units in block `12230064`.

All three original raw GitHub URLs returned 404 despite the repository being public. `archive-frozen-evidence.mjs` recovered only the original public files from exact pinned Git objects, requiring each digest to match the immutable dispute. Pages `e194c01c` adds three hash-addressed copies and an explicit provenance manifest. All 11 served assets matched source `ff1741a` at both public URLs. The verifier records the original 404s and independently hashes the archive bytes; original references and decisions are unchanged.

Owner authentication recovered and push readback confirmed `ff1741a` on PR 1. Actions still rejected fresh dispatch with HTTP 422. Final root/writing checks passed all 55 tests; six SDK tests passed. Protected snapshots matched again at `2026-11-28T13:01:58.795Z`. [Protected digests](finalization-protected-records.json). The Windows browser run finished with 134 passes, nine hosted-only skips and one WebKit axe-analysis timeout; the isolated rerun passed in 35.4 seconds. No frontend code changed after the complete 144-case hosted pass.

The [demo readiness report](final-readiness.md) consolidates verified outcomes and operating limitations. Final publication and main-branch reconciliation remain the release gate; the video is the next assignment.

## Final release sign-off

PR 1 merged successfully at `2026-11-28T13:06:25Z`, merge commit `665dda59b42c490350c3ed4c50b5566e15bc1a57`. The local main branch fast-forwarded to that commit. `verify-release-assets.mjs` then proved all 11 files at production and Pages `e194c01c` match main byte for byte. The final writing check and full three-tree security gate passed, with zero vulnerabilities in every tree. The 42-row matrix is reconciled, and the readiness report supplies the owner-facing lifecycle proof.

The bounded testnet implementation is finalized. GitHub Actions account restrictions and original raw-URL availability remain documented service limitations; neither is represented as a passing fresh CI run or an independently available original source. All live financial cases are complete and independently verified. No financial runner remains active. The next task is the demo video, which has not been created during finalisation.
