# Thesmia

Thesmia demonstrates an agent work agreement for a retry-safe orders API. A payer and developer agree on acceptance criteria, the developer submits evidence, and the payer can dispute whether the work meets those criteria. GenLayer Counsel evaluates the frozen agreement and evidence. The application verifies the decision before permitting a Sepolia escrow settlement.

The completed case used a deployed Cloudflare Worker and D1 database. Two same-key requests were sent together in each of five rounds; authenticated lookups and an independent D1 audit found one persisted order per key. The payer disputed whether client-side simultaneous dispatch proved overlapping server execution. Counsel approved the work with that limitation recorded. Both participants signed, 1 test USDC was funded, and the fulfiller received exactly 1 test USDC after arbitration and collection. This proves the deployed **reference service**, not an unrelated production orders API. Its source was committed directly, without a dedicated fix pull request.

| Component | Role |
| --- | --- |
| [Agreement workspace](https://thesmia.pages.dev) | Wallet-based acceptance, evidence, dispute, review and settlement UI |
| `app/` | Authenticated Cloudflare Worker API, D1 agreement journal and payment verification |
| `reference-orders/` | Separately deployed orders API and D1 store |
| `compat/studio-next/` | GenLayer contract compatibility, submission and readback tools |
| `fixtures/order-service/` | Reproducible deficient and corrected local retry cases |
| `evidence/reference-orders/` | Commit-pinned hosted probe, D1 audit, Counsel record and settlement replay |

The Pages frontend proxies `/api/*` to the agreement Worker at `https://arkhai-work-agreements.uhlor-metreome.workers.dev`. The order API has its own Worker and database. Payments and attestations use Ethereum Sepolia; adjudication uses GenLayer Studio-dev. This is a testnet demonstration.

The site root serves the supplied console design. Before sign-in it shows read-only demonstration records. Reown AppKit with the Wagmi adapter provides the wallet picker, including browser wallets and mobile WalletConnect. Connect a wallet, switch to Sepolia and sign the Worker challenge to load your persisted agreements. Existing agreement signatures, payment reservations, transaction tracking and verification refresh use the authenticated Worker routes. Reloads restore the wallet transport and the existing Worker session without another signature while that session remains valid. The visible Disconnect button clears the saved session and disconnects the wallet transport. Account or network changes clear the session. The role selector changes the view; the authenticated wallet determines authority. Draft creation, evidence submission and dispute authoring in the replacement console are not connected yet. No browser timer can approve evidence, finalize a decision or settle a live payment.

`app/wallet-config.json` contains the public Reown project ID and canonical origin. Allowlist `thesmia.pages.dev` in that project's Reown dashboard; its metadata URL must match the actual site. Domain verification does not override wallet security classifications. Email, social login, swaps, onramp and analytics are disabled. Connecting the AppKit transport does not authenticate a Worker session; the user must still sign the one-time challenge.

`npm run wallet:build` bundles `app/client/reown.mjs` into the ignored `app/public/wallet-kit/` directory. Preview, browser tests, local Worker development and Pages deployment run that build automatically. A `REOWN_PROJECT_ID` environment variable can override the checked-in public ID for a separate deployment. npm uses the pinned JavaScript integration dependencies; optional framework peers are excluded with the repository's `.npmrc` setting.

## Quick start

Use Node.js 24, npm and Git. No credentials are needed for the local checks.

```sh
npm ci
npm --prefix compat/studio-next ci --ignore-scripts
npm run check
npm run check:security
```

`npm run check` runs the writing check and 65 tests covering order retries, signed agreements, evidence binding, adjudication mapping and payment verification. The security command audits all three lockfiles, including the compatibility frontend. GitHub's [Check workflow](.github/workflows/check.yml) runs these gates on pushes and pull requests.

For a local agreement API, apply D1 migrations and start Wrangler:

```sh
npm run app:migrate
npm run app:dev
```

For a frontend preview against the **hosted testnet API**, run `npm run app:preview` and open `http://localhost:4173`. Wallet actions in that preview affect hosted testnet agreements. See [operations](docs/operations.md) before deploying or using funded flows.

## Reproduce the order dispute

The local fixture demonstrates why sequential retry tests are insufficient:

```sh
npm run demo:dispute
```

It reproduces the deficient implementation's concurrent duplicate and verifies the historical GenLayer decision. The fixture's adjudication uses synthetic escrow identifiers; it is separate from the signed hosted case.

The hosted reference service's [API contract and deployment instructions](reference-orders/README.md) describe its bearer-token configuration and D1 binding. The dispatch-only [GitHub Actions proof workflow](.github/workflows/order-api-proof.yml) reads `ORDER_API_BASE_URL` and `ORDER_API_DEPLOY_COMMIT` repository variables plus the `ORDER_API_TOKEN` secret. It generates fresh keys, sends two same-key POSTs together, performs a sequential retry and reads the stored rows. Its report is a CI artifact; adjudication uses the separately published, commit-pinned JSON and hash. Client dispatch timing alone does not prove server execution overlap.

The completed case is documented in [hosted order adjudication](docs/hosted-order-adjudication.md). The public [probe](evidence/reference-orders/47075345145-probe.json), [D1 audit](evidence/reference-orders/47075345145-d1-audit.json) and [signed settlement replay](evidence/reference-orders/47075345145-funded-settlement.json) bind the agreement, source commit, real escrow and fulfilment UIDs, Counsel input and final payout. The [proof run](https://github.com/luch91/arkhai-work-agreements/actions/runs/47075345145) and [final Check run](https://github.com/luch91/arkhai-work-agreements/actions/runs/47119752090) are public.

To recheck the adjudication-only transaction without signing, run:

```sh
node scripts/verify-hosted-order-adjudication.mjs evidence/reference-orders/47075345145-adjudication-job.json evidence/reference-orders/47075345145-adjudication-result.json
```

The signed settlement replay is `node scripts/verify-phase-two-settlement.mjs hosted 18818732-167b-4d33-93f1-4d8766df7cbe`; it requires the isolated local case D1 journal and public RPC access. The committed JSON retains its verified result for readers without that journal.

## Decision and payment rules

Counsel evaluates each accepted criterion against frozen evidence references. The Worker checks that findings cite supplied, hash-verified evidence and cover every criterion. `FULFILLED` can enable oracle arbitration and collection; `NOT_FULFILLED` follows the agreed refund policy; `INDETERMINATE` enters manual review and does not reserve a release. A raw Counsel verdict alone cannot trigger payment. The [hosted case record](docs/hosted-order-adjudication.md) gives the exact criteria, objections, limitations and transactions.

Private signing keys stay outside this repository. The Windows pilot scripts read protected role credentials from a local DPAPI vault and journal transaction hashes before broadcasting. Do not rerun a pending payment with a new journal or substitute a transaction hash. For deployment, signer configuration, recovery and read-only checks, follow the [operations runbook](docs/operations.md).

## Documentation

- [Hosted reference API](reference-orders/README.md): behavior, deployment and proof limits.
- [Hosted signed case](docs/hosted-order-adjudication.md): agreement, evidence, Counsel result and settlement.
- [Operations](docs/operations.md): Cloudflare deployment, secrets, payment controls and recovery.
- [Network and contract choices](docs/product-network.md): Sepolia, GenLayer and pinned interfaces.
- [Evidence and historical reports](docs/README.md): audit trail and earlier pilot cases.

Historical evidence files and reports are retained so commit-pinned references, test fixtures and prior settlement claims remain verifiable. Local build output, credentials, journals and creative production files are excluded by `.gitignore`.
