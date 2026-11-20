# Phase 0 repository and deployment audit

Observed on 20 and 21 November 2026. Upstream inspection used separate read-only checkouts. Deployment proofs below are historical where indicated.

## Upstream baselines

All repository pins are from `main`.

| Repository | Revision | Runtime and baseline command |
| --- | --- | --- |
| [Counsel](https://github.com/luch91/counsel) | `ae74a498f18952104850b34659216497c20b954a` | Node 20+, npm, TypeScript and Vitest. `npm ci` and `npm run check`. Direct contract tests use Python 3.12 and `genlayer-test==0.29.2`. |
| [Penumbra](https://github.com/luch91/penumbra) | `2cc5c14049433e419b4fd0d487fbffbe85daf8b6` | Python with gltest. Target `tests/test_dissensus_oracle.py` and `tests/test_escalating_verdict.py`. |
| [PenumbraGate](https://github.com/luch91/penumbra-gate) | `f5059fe40e1e95b7c5e1ebc76cb3c7d3b9af9245` | Standalone Python Intelligent Contract and gltest suite. Reference for contribution review only. |
| [Alkahest](https://github.com/arkhai-io/alkahest) | `fa3d72ef4262df9432be3301887e759c7e1833d5` | Solidity and Foundry for protocol tests. Bun for TypeScript SDK tests. Counsel locks `alkahest-ts@0.7.2` and `viem@2.55.5`. |
| [Natural Language Agreements](https://github.com/arkhai-io/natural-language-agreements) | `13cd580ef2417e20c0507dd22fabb719fdf4c75a` | Bun, TypeScript and `bun test`. Source declares 1.1.2. The npm registry returns 1.1.1. |
| [Internet Court skill](https://github.com/internet-court/internet-court-skill) | `462bf30efaea73c8af4ed9d6e9970d4495224ad2` | Skills and reference material, including the Arkhai Alkahest references. |
| [Git Escrow](https://github.com/arkhai-io/git-commit-trading) | `66ae4f5c1bd5fd825c68026aab849f50ead6b126` | Bun, TypeScript and Foundry. Outside the first integration slice. |

## Counsel integration points

- The entry points are `src/cli.ts`, the public exports in `src/index.ts` and the static `site/`. The audited revision has no agreement web API. The seven stages are intent, demand, preflight, escrow, evidence, adjudication, and settlement and record.
- Reuse `src/agent/orchestrator.ts`, `src/supervision/`, `src/genlayer/`, `src/sdk-wrapper/` and the confirmation gates. The audited source declares package version 1.2.0, while npm currently resolves 1.0.1. Build the pinned source for integration.
- `JsonReceiptStore` serialises writes within one process and replaces the local file atomically. A hosted API needs a persistent receipt implementation with transactional state updates.
- The current supervisor validates the canonical SHA-256 input and restricts submissions to the deployer. Its deployed ABI must match the client. The older Studionet proof does not expose `evaluate_bytes` or `get_authorized_submitter`.
- Counsel's current client reads finality and a decision by input hash independently. Before settlement, the integration must also verify the transaction execution, destination and submitted calldata, and compare the hash stored in the decision against the expected input hash.
- The current contract accepts at most three public HTTPS references and caps captured evidence at 12,000 characters per item. It throws on non-2xx evidence. Test the actual public evidence path before using it, and preserve the required manual-review outcome if material evidence is inaccessible.

## Network topology

Use Studionet (61999) for the first GenLayer integration candidate, with the existing Penumbra deployments and a dedicated Counsel supervisor if runtime compatibility is confirmed. Counsel can coordinate separate transactions on the same network. Prove submission, successful execution, finality and result binding for each step before using a signal. Keep agreement payment on Ethereum Sepolia (11155111). [GenLayer network documentation](https://docs.genlayer.com/developers/networks)

| Network | Address | Read-only evidence |
| --- | --- | --- |
| Studionet | `0x5625e62454aCA655dD26D0243A2301c7D3281584` | DissensusOracle schema returned. `resolve(string)` is a non-payable write. `get(int)` returns JSON with the question, verdict, dissensus score, sample size and contested flag. Historical deployment transaction `0xe532190c81525772cf790b9be64c6eff6f55083c56c013b0ae9faae4f4264a14` reported `FINALIZED`. |
| Studionet | `0x8C45C2E55B24459CF93F61095ea3205E3790A3FF` | EscalatingVerdict schema returned. `open_dispute(string)` is payable and returns the dispute ID. `resolve(int)` is non-payable. Historical deployment transaction `0xf6ea0037f6bc6d6417ede84ee6372f501b1b8a0b7f7e86a96172a020e8d1dc9d` reported `FINALIZED`. |
| Studionet | `0x44Bc848535305569F64b19DbF9405c8f8A3C3D89` | Earlier Counsel supervisor schema returned with `evaluate` and `get_decision`. Historical evaluation `0x8f91a9efceac08c1d77c12b90b4bd54dfa7d1ffd661e2efed28d5107d3f593a5` reported `FINALIZED`. Kept as proof only. |
| Bradbury | `0x3A3aD40eBD3AdcbFd79467b55C8e64304093FC4a` | Both tested Bradbury endpoints report chain ID 4221 and the documented Phase 2 block-zero hash. The schema RPC on `rpc-bradbury.genlayer.com` returned `invalid_contract runner absent`. Historical transaction `0x5807edb7964e8bf9f5c356ec889a521e84760ab63f96a83bc031a6d7d726ed3b` returned `Uninitialized`. |
| Bradbury | `0xa835AF23579a3dE4d638A532621c917917fBc9D1` | The combined proof supervisor returned the same schema error. Historical transaction `0x2ddbcc61fe4d5d02be8d2c8c8f9a91ed7dbc6a26ac7bcb94aab713a556c6dee7` returned `Uninitialized`. |

The EscalatingVerdict source stores `gl.message.value` as stake and routes zero value to the strict tier. Use zero value only for this mission. Both Penumbra outputs are evidence about the dispute. Only the final, bound Counsel adjudication can authorise a proposed settlement. Verify transaction-to-record linkage without relying on a global latest record.

## Payment route and signers

Counsel's historical Sepolia proof used the Alkahest ERC-20 escrow deployed at `0xb2c808911e84e80156101983897da7c80e13cb47` and testnet USDC at `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`. A Tenderly Sepolia RPC receipt for [collection](https://sepolia.etherscan.io/tx/0x17f998a92ff0602ec490667846cab665fb02db366c410da005b87135c6f76600) returned status `0x1`, an escrow collection event binding the escrow and fulfilment UIDs, and a transfer of 1,000,000 base units from the escrow to the recipient. PublicNode returned an empty receipt for that historical transaction.

The audited route uses a locally configured Sepolia oracle signer. The operator reads and verifies the GenLayer decision before submitting a Sepolia arbitration, and the authorised beneficiary collects after confirmation. This is a trusted oracle hand-off across networks. The historical demo used the same testnet address as oracle and recipient. The new workflow needs distinct agent identities and must verify the intended beneficiary and payer.

A negative arbitration blocks collection. Alkahest's reclaim path is expiry-gated. Confirm the SDK and deployed contract path before exposing refund, then verify refund events and token movement separately. An undetermined decision leaves the application in manual review with no automatic transaction.

## Hosting and remaining proof

Cloudflare Workers Free documents 100,000 requests per day and 10 ms CPU per request. D1 Free supports up to 10 databases and 500 MB per database. Public, immutable demo evidence can use pinned source and reports. Private evidence requires scoped access and separate account quota verification. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

Account resource quotas and deployment permissions still need to be checked before release. The exact supervisor runtime, authorised testnet signer, fresh Penumbra write proofs, evidence retrieval and fresh Sepolia payment lifecycle are open release gates. The historical proof is evidence for adapter selection only.

## Baseline test results

- Counsel type checking, all 68 TypeScript tests, the build and offline demo passed. All 13 direct GenLayer tests passed in an isolated Python 3.12.10 environment. The shell's default Python 3.11 failed to import `collections.abc.Buffer`.
- The original Penumbra test config required an unrelated Asimov secret, and Counsel's config declared only localnet. A Studionet-only temporary test config lets the audited test sources run without those settings.
