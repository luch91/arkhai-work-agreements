# Arkhai Work Agreements

Arkhai Work Agreements is the working title for a Builders Working Group integration with Counsel, GenLayer and Arkhai. The first agreement concerns an order API that must create one order when the client retries with the same key, including during concurrent retries.

Counsel coordinates the agreement and dispute. Penumbra supplies assessment signals. The Counsel supervisor evaluates the evidence against the accepted criteria on GenLayer. Alkahest holds the payment on Ethereum Sepolia. An authorised operator must confirm any settlement after the decision and case binding have been verified.

## Agreement workspace

Use the [hosted Cloudflare workspace](https://arkhai-work-agreements.uhlor-metreome.workers.dev) with a wallet extension. The pilot uses Ethereum Sepolia for payments and Studio-dev for adjudication. See the [network decision](docs/product-network.md) and [operations runbook](docs/operations.md) for deployment and recovery.

For local development with Node.js 24, run `npm ci`, `npm --prefix compat/studio-next ci --ignore-scripts`, `npm run app:migrate` and `npm run app:dev`. Run `node scripts/check-hosted-app.mjs <origin>` to check the deployed or local API through agreement acceptance.

## Local checks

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
