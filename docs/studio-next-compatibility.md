# Studio-dev compatibility report

Verified on 21 November 2026. Studio-dev is a separate compatibility target at `https://studio-dev.genlayer.com/api`, chain ID `61997`. Stable Studionet continues at chain ID `61999`. The historical Bradbury proofs remain recorded against their original network.

## Exact toolchain

| Component | Stable baseline | Isolated Studio-dev |
| --- | --- | --- |
| JavaScript SDK | `genlayer-js@1.1.8` in this repository and the global CLI. Counsel uses its own TypeScript RPC adapter and declares no GenLayer JS dependency. | `genlayer-js@2.0.0-rc.3` for SDK and CLI scripts. The wallet frontend uses `2.0.0-rc.1` because that is the exact SDK dependency of Transaction Kit. |
| CLI | Global `genlayer@0.39.2` in the original audit | `genlayer@0.40.0-rc.6` was used for the historical audit. The unused package-local CLI was removed on 28 November 2026; current scripts use the pinned JavaScript SDK directly. |
| Test tool | Counsel pins `genlayer-test==0.29.2`. Penumbra leaves it unpinned. The controlled baseline used `0.29.2`, `genlayer-py==0.16.3`, `pytest==9.2.0` and Python `3.12.10`. | `genlayer-test==0.30.0rc3`, `genlayer-py==0.19.0rc3`, Python `3.12.10` |
| GenVM | Counsel direct tests executed on `v0.2.16`. The three upstream contracts declare the `py-genlayer:1jb45aa8ynh2a9c9xn3b7qqh8sm5q93hwfp7jqmwsfhh8jpz09h6` legacy runner. | Migrated source declares `py-genlayer:kzybg95x1gn21dw72m7hyg0maaap04n4nx55j9yt6fkdqxtz6bz0`, the official `v0.4.0-rc1` Python runner. |
| Studio and consensus | Stable `sim_getFeeConfig` returned method not found, consistent with the pre-v0.123 path. | The preview returned a v0.6 fee configuration and recognised the v0.4 runner. Studio `v0.123.0-rc.13` is a published Git tag. The exact build currently serving the endpoint was unavailable through the version RPCs probed. |
| Transaction Kit | Separate from the stable reader | Frontend pins `@genlayer/transaction-kit@0.1.0-rc.2` and uses its EIP-1193 quote, submit and tracking APIs. |

The shell's unqualified Python points to Anaconda 3.11.4 with `genlayer-test==0.1.2`, `genlayer-py==0.3.0` and `pytest==8.4.2`. It failed the upstream baseline because `collections.abc.Buffer` requires Python 3.12. Use the isolated test environment.

Sources [Consensus v0.6 migration](https://docs.genlayer.com/developers/consensus-v06-migration), [Studio RC tag](https://github.com/genlayerlabs/genlayer-studio/tree/v0.123.0-rc.13), [JavaScript SDK RC](https://github.com/genlayerlabs/genlayer-js/releases/tag/v2.0.0-rc.3), [CLI RC](https://github.com/genlayerlabs/genlayer-cli/releases/tag/v0.40.0-rc.6), [Python SDK RC](https://pypi.org/project/genlayer-py/0.19.0rc3/), [gltest RC](https://pypi.org/project/genlayer-test/0.30.0rc3/) and [Transaction Kit RC](https://www.npmjs.com/package/@genlayer/transaction-kit/v/0.1.0-rc.2).

## Contracts and state

All three contracts required a source port for a new deployment explicitly targeting v0.4. Their v0.2 deployments can remain on their existing executor where supported. The new files live in `compat/studio-next/contracts/` and retain the upstream MIT notices. The code uses the v0.4 contract base, storage types and integer annotations. The Counsel port maps its validator callback to `gl.vm.run_nondet`, the successor to the legacy `run_nondet_unsafe`. EscalatingVerdict uses the v0.4 account value transfer. These three contracts have no internal child deploy or contract call; EscalatingVerdict's treasury withdrawal emits a finalization-stage external value transfer.

| Contract | Existing Studionet reference | State needed for a future production migration |
| --- | --- | --- |
| CounselSupervisor | `0x44Bc848535305569F64b19DbF9405c8f8A3C3D89` (earlier ABI) | Retain each case's canonical input, input hash, policy, historic decision and final transaction receipt. The decision map is keyed by input hash, so reconstruct the key index from Counsel case records. Establish a new authorised submitter through the replacement deployment. |
| DissensusOracle | `0x5625e62454aCA655dD26D0243A2301c7D3281584` | Export constructor settings and read records by `count()` and `get(id)`. Retain original record IDs, question, verdict, sample size, disagreement score and contested flag. |
| EscalatingVerdict | `0x8C45C2E55B24459CF93F61095ea3205E3790A3FF` | Export owner, thresholds, the dispute index, stakes, verdicts and treasury/accounting state. Reconcile liabilities and on-chain balance with the owner before any treasury action. |

An export must record chain, contract address and finalized cutoff. Preserve historical cases at their original address or point them to an archived, verified snapshot. Replay would rerun model judgments and may change an outcome. A new deployment starts with empty state and its own record IDs. A future backfill requires a separately reviewed import path. [GenVM v0.4 migration guide](https://sdk.genlayer.com/main/executors/v0.4/python-sdk/migration-guide.html) [GenVM v0.4 runner changelog](https://sdk.genlayer.com/main/executors/v0.4/python-sdk/changelog.html)

## Reproduce the checks

From `compat/studio-next` with Node 24, run `npm ci --ignore-scripts`, `npm test` and `npm run probe`. The probe checks the live chain and fee capability, requests a fresh SDK estimate and asks the endpoint to generate schemas from each migrated source. It performs read-only RPC calls.

For the wallet review UI, run `npm ci` and `npm run dev` in `compat/studio-next/frontend`. The job file contains `id`, `operation`, `profile` and optional `appealRounds`. A write operation specifies `kind: "write"`, `address`, `functionName`, `args` and an optional decimal-string `payableValue`. A deploy specifies `kind: "deploy"`, the full Python `code` and optional `args`. The UI shows the live deposit, payable value, allocation and appeal/rotation posture before opening the wallet. An unresolved attempt requires recovery by hash.

The same job file works with `node submit.mjs quote <job.json>`. For an authorised send, configure a dedicated Studio-dev signer and set separate base-unit caps in `STUDIO_NEXT_MAX_FEE` and `STUDIO_NEXT_MAX_PAYABLE_VALUE`. Supply the signer in the local process environment as `STUDIO_NEXT_OPERATOR_KEY`. Run `node submit.mjs send <job.json>`, then `node submit.mjs track <transaction-hash>`. The send command reserves the job ID before signing. An ambiguous send keeps the reservation. Recover it from the signer history and track that transaction hash. The application must retain the job and wallet account association across restarts.

`fees.mjs` is the backend submission entry point. It checks the Studio-dev chain, reads the measured method allocation, obtains the live SDK estimate, and forwards that distribution and fee deposit with a separate `value` field. A Worker can reuse the quote and submit functions with its own approved signing and durable job mechanisms. The current repo has no deployed Worker.

### Fee profiles

Create a Python 3.12 environment in `compat/studio-next` and install `requirements.txt`. The profile tests default to skipped. To run transactions, set `STUDIO_NEXT_RUN_FEE_TESTS=1`, configure the isolated signer and provide an authorised per-invocation `STUDIO_NEXT_TEST_BUDGET` in base units. The suite estimates each transaction and reserves protocol deposit plus payable value against that budget before sending. `STUDIO_NEXT_PROFILE_OPTIONS` optionally provides reviewed SDK allocation options for the profiling run, such as an externally measured message budget. The state-changing treasury test requires `STUDIO_NEXT_TEST_PAYABLE_BRANCH=1`. The adjudication cases require the pinned public evidence report URL and its expected outcome in `STUDIO_NEXT_IDEMPOTENCY_EVIDENCE_URL` and `STUDIO_NEXT_IDEMPOTENCY_EXPECTED_VERDICT`.

Run each profile separately to avoid merging similarly named methods across contracts.

```text
python -m pytest profile_tests/studio_next_test.py::test_dissensus_oracle --network studio_devnet --fee-profile artifacts/dissensus-fee-profile.json -v -s
python -m pytest profile_tests/studio_next_test.py -k escalating_verdict --network studio_devnet --fee-profile artifacts/escalating-fee-profile.json -v -s
python -m pytest profile_tests/studio_next_test.py::test_counsel_supervisor --network studio_devnet --fee-profile artifacts/counsel-fee-profile.json -v -s
python -m pytest profile_tests/studio_next_test.py::test_api_idempotency_dispute --network studio_devnet -v -s
```

The measured profiles in `compat/studio-next/profiles/` use the `gltest` fee collector and the finalized run receipts. `profile_tests/collect_finalized.py` checks the recorded deposit and payable value against each receipt before aggregation. It preserves the live treasury message budget when that budget was available at execution and Studio reports zero message fees consumed. [Fee profiling and estimation](https://docs.genlayer.com/developers/decentralized-applications/fee-profiling-and-estimation) [Fees and Transaction Kit](https://docs.genlayer.com/developers/decentralized-applications/fees-and-transaction-kit)

## Observed results

- Stable baseline: 68 Counsel TypeScript tests and 13 direct GenLayer tests passed. Three hosted Penumbra tests passed, covering a DissensusOracle resolution, zero-stake escalation intake and a strict-tier resolution. The hosted Counsel smoke deployment completed, then the network reset the HTTPS connection during estimate of its evaluation write.
- Studio-dev returned chain ID `61997` with fees enabled. `genlayer-js@2.0.0-rc.3` returned a live default fee estimate of `100000000000010352` base units during the probe. This was a network-default quote, not a measured agreement-workflow profile.
- Studio-dev generated the live schemas for all three exact migrated sources. The schemas exposed both Counsel evaluation methods, the DissensusOracle assessment/read methods and EscalatingVerdict's payable dispute and treasury methods.
- The authorised run used a dedicated signer, `0x875C380d2CFE7b6BaFDF34F57394E4FEF332e205`, funded with 10 Studio-dev test GEN from the faucet. The quote ledger enforced the authorised cap against fee deposits and payable value before signing each transaction.
- Each migrated deployment finalized with `FINISHED_WITH_RETURN`. The underlying settlement examples in the compatibility cases use synthetic escrow and fulfilment UIDs. They do not move Sepolia funds.

| Studio-dev contract | Address | Finalized deployment transaction |
| --- | --- | --- |
| CounselSupervisor | `0x802dfB88ccfFc4959c91047109C2a4723f29F066` | `0x39a9033baaf019a9024d21c4039b64d8157c64f9af45db6afd911f1b0e65d9f7` |
| DissensusOracle | `0x128394B37cA6E33f0b7711Ec6e87958568A36556` | `0x32ec2b0ac00102fd93cc3231d69a8efadbb2080a1c87f9d8ed765d920824b571` |
| EscalatingVerdict | `0xa3dED11F25D11c71353b977Da36ebF8B040D2C65` | `0x78991b90bbabd305b586eb43c6df7fc346a0bf2a518522afc8e52494b436a864` |

| Scenario | Verified finalized result | Transaction |
| --- | --- | --- |
| DissensusOracle assessment | Verdict `no`, disagreement 0 out of 1000, sample size 5 | `0x9ea6489cb8dc6bbb31719b8e6081aaa9cf2d1c27666f7d31f028c4a703c2784b` |
| EscalatingVerdict intake at zero stake | Created dispute 0. Payable value was zero. | `0xccc8f1316f82fbc14ba372151de52e04850fffd3b5eff3b15f56327cec133041` |
| EscalatingVerdict zero-stake resolution | The stored strict-tier verdict was `no`. | `0x80dfa4a40f864c47cd20ce11dfc5daae6d71da35fb813a834d11a1d4cbc7c995` |
| Counsel with insufficient evidence | Finalized `undetermined`, requiring manual review. | `0xd2b24e47ed87494bd0a9b8fae06b1bff10584e8625201ed0cab244f61b7fd8c6` |
| Replay of the same Counsel input | Finalized with `FINISHED_WITH_ERROR`. | `0xb67227c96bd328e158aa2fb31818db734b76c1f489896bdfb0cd0460b0864c0a` |
| Counsel with the recorded order API report | Finalized `approve`. The rationale cited distinct-key coverage and one persisted order for 16 overlapping retries. | `0xb57e305bee32625e7d6f9632dae51bc31441c381b5abbf48c2c1f20be6788f5e` |
| EscalatingVerdict comparative tier | Finalized resolution after receiving one test base unit. | `0xa145bf676bfec1a6a9967f5724dc073121ee6049cf26b164e7693d21827846e6` |
| EscalatingVerdict multi-lens tier | Finalized resolution after receiving two test base units. | `0x909502a4ecbce94efb12caa68ae10378f169a3215eebf8b190766f41b407635d` |
| EscalatingVerdict treasury withdrawal | Finalized an external transfer of three test base units to the signer. Contract balance was zero after finalization. | `0x576fcae3c85b9fefa26c8f2d9c21133c194815d6fe8976d09410538d5ffe99aa` |

The compatibility report is bound to local fixture commit `5235c378384190aa600f35dfa229345b4b1bee12`. Its five observed test groups are included in `compat/studio-next/evidence/idempotency-case.json`. The temporary HTTPS echo reference returned the exact report bytes before submission. The report separates this case from any live Alkahest escrow or eventually published GitHub CI run.

The completed run has 14 finalized transactions. Protocol deposits totalled `404192485600144928` base units, plus three payable base units. The signer ended with `9998762179999987482` base units and the EscalatingVerdict contract ended with zero. On this dedicated signer, those balances reconcile to `1237820000012518` base units in net fees and `402954665600132410` base units in refunded fee deposits. All amounts were on Studio-dev.

The one-step write estimator rejected the treasury request. A read-only simulation with the owner as caller returned a three-unit external transfer to the owner. The final SDK estimate used the simulation's execution budget and a message budget derived from the live external gas limit and price cap. The final receipt and contract balance confirmed the transfer.

Run `npm run verify:evidence` from `compat/studio-next` to check the receipts and stored decisions against `evidence/finalized-run.json` while the preview data remains accessible. The standalone `genvm-lint@0.10.0` passed its AST checks and received HTTP 404 downloading the v0.4 SDK asset for semantic validation. The live Studio-dev schema and transaction checks exercised the deployed runner directly.

On 22 November 2026, the read-only probe returned chain ID 61997 and fees enabled. All 14 compatibility receipts and the separate deficient-fix receipt matched live finalized transactions. The three stored decisions matched their recorded verdicts. The installed SDK, CLI and Transaction Kit pins were checked against npm. The validator changelog identifies Consensus `v0.6-rc-1` and node `v0.6.0-rc.1` as a paired release. The endpoint did not expose its exact deployed node or Studio build. [GenLayer validator changelog](https://docs.genlayer.com/validators/changelog)
