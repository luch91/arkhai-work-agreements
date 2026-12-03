# Thesmia

Thesmia is a Builders Working Group integration with Counsel, GenLayer and Arkhai. The first agreement concerns an order API that must create one order when the client retries with the same key, including during concurrent retries.

Counsel coordinates the agreement and dispute. Penumbra supplies assessment signals. The Counsel supervisor evaluates the evidence against the accepted criteria on GenLayer. Alkahest holds the payment on Ethereum Sepolia. An authorised operator must confirm any settlement after the decision and case binding have been verified.

## Agreement workspace

Use the public [Thesmia workspace](https://thesmia.pages.dev) with a wallet extension. The unchanged backend API remains at `https://arkhai-work-agreements.uhlor-metreome.workers.dev`; the Pages frontend proxies only `/api/*` to that Worker so browser traffic remains same-origin. The pilot uses Ethereum Sepolia for payments and Studio-dev for adjudication. See the [network decision](docs/product-network.md) and [operations runbook](docs/operations.md) for deployment and recovery.

For local development with Node.js 24, run `npm ci`, `npm --prefix compat/studio-next ci --ignore-scripts`, `npm run app:migrate` and `npm run app:dev`. Run `node scripts/check-hosted-app.mjs <origin>` to check the deployed or local API through agreement acceptance.

## Local checks

Run `npm run check:security` to audit the root, isolated Studio-dev SDK and compatibility frontend dependency trees, including tooling. The settlement operator uses Viem with pinned Alkahest ABI artefacts; it no longer installs the Alkahest SDK or its vulnerable Zod 3 dependency.

To preview the frontend against the hosted testnet API, run `npm run app:preview` and open `http://localhost:4173`. This server forwards `/api/*` to the existing Worker, including wallet sign-in. Actions affect hosted testnet agreements. The browser fixture server is for automated tests and does not provide an API connection.

Use Node.js 24 and Git. Run `npm ci`, then `npm run check` from this repository. The checks cover the writing policy, local order API regressions, dispute evidence and receipt verification. They run without credentials.

To reproduce the disputed fix and verify the live GenLayer verdict from a full clone, run:

```sh
npm --prefix compat/studio-next ci --ignore-scripts
npm run demo:dispute
```

Sequential retries persist one order. The competing requests in the deficient fixture persist two. The demo verifies the pinned fixture, reproduces the failure, checks the finalized Studio-dev transaction and prints the rationale stored by the supervisor. The adjudication uses synthetic escrow identifiers. The separately verified historical Alkahest collection is documented below.

The evidence snapshot uses version 1, UTF-8 JSON, fixed property ordering, evidence sorted by ID and SHA-256. The digest binds the exact snapshot bytes. Evidence provenance and content verification still depend on the system or verifier that supplied the records.

Run `npm run audit:collection` to verify the historical Counsel Sepolia collection against a public RPC. It checks chain ID, transaction success, finality, the canonical block, the escrow and fulfilment IDs, and the exact USDC transfer. `SEPOLIA_RPC_URL` can point to another archival Sepolia RPC.

Run `node scripts/verify-supervisor.mjs <query.json>` to read and verify a Studionet Counsel decision. Supply the supervisor `address`, `submitter`, `transactionId` and the `envelope` returned by Counsel's `createSupervisionEnvelope`. Run this with a query produced from the stored case. The command requires no wallet and performs read-only RPC calls.

See the [Phase 0 audit](docs/phase-0-audit.md) for pinned upstream revisions, network checks and open release gates.

The [Studio-dev compatibility report](docs/studio-next-compatibility.md) records the GenVM v0.4 source ports, isolated release candidates and fee tests.

See [lifecycle verification](docs/lifecycle-verification.md) for the deficient-fix adjudication and the fresh Sepolia operator flow.

The [hosted order adjudication](docs/hosted-order-adjudication.md) uses a deployed reference order API, a GitHub Actions concurrency probe, an independent D1 count and finalized GenLayer decisions. The later signed testnet case funded 1 test USDC and settled it after Counsel approved the disputed work. The earlier adjudication-only case remains separate and had no payment. Neither case claims behavior of an unrelated production orders API.

The [requirements traceability matrix](docs/requirements-traceability.md) maps every applicable handover requirement to source, automated, deployed and live-chain evidence. It also distinguishes fixture coverage from live financial execution and records the remaining gates; the project is not declared demo-ready while those gates remain.

## Current pilot status

The published dashboard is at [Thesmia](https://thesmia.pages.dev). The [readiness report](docs/final-readiness.md) indexes the finalized testnet release: 144 hosted browser passes, clean full dependency audits, independently verified expiry reclaim and new hosted rejected refund. PR 1 is merged and the published files match main. The release is ready for demo-video preparation. The older pilot receipts below remain historical evidence.

The hosted pilot agreement has finalized funding of 1 test USDC in the Sepolia Alkahest escrow. The replacement Studio-dev supervisor is pinned in the application configuration. See the [release matrix](docs/release-matrix.md) for the agreement, funding receipt, deployment records and remaining verification work.

The funded pilot is now `settled` at agreement revision 25. Its immutable evidence snapshot, fresh Penumbra assessments, structured Counsel recovery decision, Alkahest arbitration and exact 1 test USDC collection are recorded in the [lifecycle evidence](compat/studio-next/evidence/pilot-lifecycle-verification.json). The original revision-19 `manual_review` decision remains in append-only history; it was not edited or treated as settlement authority.

Agent operators can run `node scripts/agent-fulfilment.mjs` with the trusted workspace origin, agreement ID and a private local journal path. Bind the existing fulfiller signer through `SEPOLIA_OPERATOR_KEY` and set the authorised `SEPOLIA_MAX_GAS_WEI`. The command uses the saved fulfilment record and hosted reservation. Keep the journal for recovery and rerun with the same path until the original hash reaches finality.

For the existing Windows testnet pilot, use `scripts/agent-pilot-fulfilment.ps1` with a private journal path. It opens the original fulfiller credential from the Windows DPAPI vault under the provisioning user account. Add `-Inspect` to verify the hosted acceptance and read the fulfilment without reserving or broadcasting a transaction.

Authenticated post-fulfilment actions use `scripts/agent-pilot-actions.ps1`. The wrapper opens only the selected DPAPI-protected role credential, while `agent-agreement-actions.mjs` authenticates the exact participant and sends idempotency-keyed evidence, dispute or response actions. Signing material is removed from the process environment and never appears in the action file or API response.

After a verified Counsel approval, `scripts/agent-pilot-payment.ps1 -Step arbitrate` and `-Step collect` execute the reserved Worker calls with the existing oracle and fulfiller credentials. Each command writes the transaction hash and exact reservation to a private DPAPI-vault journal before broadcast, reports the same hash to the Worker, and independently verifies finality. Collection additionally checks the fulfiller's block-to-block USDC balance increase.

The funded pilot's first bound Counsel run is recorded in `compat/studio-next/evidence/pilot-lifecycle-verification.json`. Its raw approval lacked the required cited criterion records, so the Worker correctly persisted `manual_review` and sent no settlement transaction. A distinct retry against the unchanged frozen snapshot used the structured supervisor and returned two complete criterion findings with frozen evidence IDs and hashes. Only the Worker's resulting revision-21 `release_ready` state enabled settlement.

Structured adjudication recovery preserves that revision-19 decision in `decisionHistory` and creates a new Counsel-only job only when the oracle confirms the exact prior transaction. Counsel findings use criterion number, explicit result, exact frozen evidence URLs, and the Worker's resolved evidence IDs and content hashes. Any missing criterion, citation, malformed result or contradiction remains indeterminate.

The funded pilot's fulfilment was submitted and independently verified on Sepolia. The canonical record binds the idempotent order-handler patch, concurrent retry report, agreement `6f61265a-56d1-4988-942b-ce976c56cba0`, accepted terms hash and funded escrow. Transaction `0xfde22e2784feb88a5780bebafe781103357df261781f7acfe3155a3e99787929` created fulfilment UID `0x882e14e485214cbe37c03be1d43dfe54ee43d0ea7a08de78a5135c8fbd3242a6`. The Worker verified finality and advanced the agreement to `under_review`.

Settlement used arbitration transaction `0xebb8bc43b9af61409aae9e6b8f01c08b896def490fc950b369086dd0a38e2250` and collection transaction `0xba3831bf3d41cea1b77f7b8ed49289793769f80c0889e98b5263522c968664e4`. Independent finalized-state reads matched the actual escrow and fulfilment, confirmed escrow revocation, and measured the accepted fulfiller's USDC balance changing from 0 to 1,000,000 base units in collection block 12208979.

Run `node scripts/verify-pilot-settlement.mjs` for a read-only reconciliation of production D1, finalized Counsel, the Sepolia arbitration and collection receipts, and the fulfiller's block-to-block USDC balance increase. Set `SEPOLIA_VERIFY_RPC_URL` to a trusted public or authenticated archival Sepolia endpoint when the default endpoint is unavailable. The command does not sign or broadcast a transaction.

The earlier revision-19 `manual_review` transition is also the live protected-outcome proof required by the handover. Its finalized but structurally unverifiable Counsel result caused no arbitration or collection; a historical Sepolia read at the persistence timestamp showed the full 1 test USDC still held by the unrevoked escrow. A distinct live expiry case now has a [verified refund proof](compat/studio-next/evidence/handover-expiry-verified.json), including both signatures, the original receipts, actual expiry, escrow revocation and exactly 1 test USDC returned to its payer.
