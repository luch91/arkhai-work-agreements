# Lifecycle verification

## Deficient order fix

The fixture at commit `c325ec69f6e3b41fe3a5107592b0d498d7de1fd4` passed sequential replay: both responses returned order ID 1, and the database held one sequential order. Two workers then sent the same key and payload through the order handler. After both workers checked the database and before either inserted, a barrier released them together. Both returned HTTP 201, with IDs 2 and 3. Two records persisted where the agreement required one.

The existing Studio-dev CounselSupervisor finalized `reject` for the submitted report. The stored rationale identifies the failed overlapping retry criterion. The read-only verifier checks that the transaction used the existing supervisor and authorised submitter, executed successfully with finality, and carried the exact adjudication calldata. It also verifies the SHA-256 digest of the report and reads the decision using the finalized state.

- [Deficient-fix record](../compat/studio-next/evidence/deficient-fix.json)
- [Studio-dev transaction](https://explorer-studio-dev.genlayer.com/tx/0x9b5d2fea8bb1d579618a7e6e7c243eb6648579e844b5f6e254d9e6bec042f83f)
- Fee deposit `400346250012941` base units. Payable value `0`. Observed signer balance after finalization `9998682351249986453`. Conservative total reserved across the Studio-dev runs `404592831850157872`, below the authorised `10000000000000000000` base-unit cap.

Run `npm run demo:dispute` from a full clone with the root and Studio-dev dependencies installed. The command checks that the fixture and harness match the pinned commit, reruns the fixture and verifies the decision on the live preview network. From `compat/studio-next`, run `npm run verify:evidence` for all of the compatibility receipts. The stored escrow and fulfilment UIDs for this negative case are synthetic.

## Fresh Sepolia settlement

The funded pilot's fulfiller submitted the pinned order-handler patch and commit-pinned retry report. The statement identifies the evidence limitation: the run exercises the repository's SQLite fixture on Node.js 24 rather than a separately deployed production order API. All five order-service test groups passed, including 16 overlapping same-key requests through two workers and distinct-key persistence.

The DPAPI-protected accepted fulfiller `0x3a7d9e7e7a2a7dd183a6780c2b19e5c1b543ae09` signed the reserved Sepolia call. Transaction `0xfde22e2784feb88a5780bebafe781103357df261781f7acfe3155a3e99787929` succeeded in block `12208328`, block hash `0x5c5c209c14cf2dc3bc8865c1f5857443bdfa371a77a0269942c8fce2af1a668c`. It created fulfilment UID `0x882e14e485214cbe37c03be1d43dfe54ee43d0ea7a08de78a5135c8fbd3242a6`, referencing escrow `0xd30cd42f4526902cf1ad216410a78c2286360436766e84b204723e988f5c4a93` and the exact canonical fulfilment bytes. The Worker independently verified the finalized receipt and advanced the persisted agreement to `under_review`.

The collection path uses three distinct addresses for the payer, fulfiller and trusted oracle, and one test USDC. Use the pinned Alkahest TypeScript SDK deployment registry on chain ID `11155111`. The verified historical payment remains a separate audit proof.

Install the locked dependencies from both the repository root and `compat/studio-next`. The local operator command is `node scripts/sepolia-settlement.mjs <step> <case.json>`. The `inspect` step needs the `payer`, `fulfiller` and `oracle` addresses. It checks chain, bytecode and both asset balances using public RPCs. `acceptance-message` additionally needs a unique `id`, positive integer `version`, exact `terms` text and decimal Unix timestamp `expires`. Each party signs the returned message. The signed case then carries `acceptance.payer` and `acceptance.fulfiller`.

1. Run `approve-token` and `fund` as payer. Record the two hashes in `transactions` under their step names, and record the escrow attestation's `escrowUid`.
2. Add the exact `fulfilment` statement. Run `fulfil` as the fulfiller, recording its hash and `fulfilmentUid`. Run `request` as the same fulfiller.
3. Use the actual `escrowUid` and `fulfilmentUid` in the Counsel case. Set `dispute.id`, `dispute.canonical` and `dispute.hash` from the frozen evidence workflow, and list the verified HTTPS references under `dispute.references`. Run `node scripts/prepare-adjudication.mjs <case.json>` to prepare the Studio-dev fee-profile job. Review the quote using the CLI or Transaction Kit frontend. After authorised submission, record the finalized approval under `adjudication.transactionId` and copy the job's `canonicalInput` to `adjudication.canonicalInput`. This decision is separate from the test cases with synthetic UIDs.
4. Run `arbitrate` as the oracle, then `collect` as the fulfiller. The operator must explicitly confirm each step with `SEPOLIA_CONFIRM_STEP=<case-id>:<step>`, a `SEPOLIA_MAX_GAS_WEI` limit, and its required wallet key in the local process as `SEPOLIA_OPERATOR_KEY`. The verifier reads finalized predecessor receipts and checks the funding, fulfilment and arbitration events. Collection also checks the oracle's decision key against the exact demand bytes. The CLI records the hash immediately after broadcast, before the Alkahest SDK waits for an attestation. A broadcast without a returned hash retains its reservation pending recovery.
5. Record `transactions.collect` and run `verify`. It checks canonical Sepolia finality, exact collection and transfer logs, and the fulfiller's USDC balance at the blocks before and after collection.

The Sepolia preflight found the deployed escrow, arbiter, fulfilment attester and EAS contracts, and confirmed that the test USDC token uses six decimals. At the initial preflight, all three dedicated signer accounts had 0 test ETH and 0 test USDC. Later checks confirmed Sepolia ETH in all three wallets, finalized funding of 1 test USDC and the verified fulfilment above. See the [release matrix](release-matrix.md#evidence-and-next-actions) for the funding and fulfilment receipts. The pilot still requires adjudication and settlement.
