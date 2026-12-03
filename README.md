# Thesmia

Thesmia is a testnet work agreement app for payers, developers and autonomous agents. It connects clear acceptance criteria, verifiable delivery evidence, dispute review and escrow settlement in one shared record.

When a payer says a software task is incomplete and a developer says it is done, payment alone cannot explain who is right. Thesmia records what both sides accepted, preserves the evidence each side submitted, and asks GenLayer Counsel to assess disputed criteria. The Worker validates that decision against the frozen input before enabling the applicable payment path.

[Open Thesmia](https://thesmia.pages.dev) to connect your wallet, or [explore the demo](https://thesmia.pages.dev/?demo=1) without connecting. The demo is explicitly separate from your wallet workspace. It includes illustrative sample records and one published, completed reference case. It cannot send transactions or alter your agreements.

## How it works

1. **Agree:** the payer drafts the task, deliverables, acceptance criteria, evidence requirements, delivery deadline and escrow expiry. The payer proposes it with a signature; the fulfiller signs the same version.
2. **Fund:** the payer approves the escrow allowance and funds **1 test USDC on Ethereum Sepolia**. Each transaction is quoted by the Worker and confirmed in the wallet.
3. **Deliver:** the fulfiller records a completion statement and delivered references, attaches evidence and attests the fulfilment on Sepolia. The payer can also attach evidence before opening a dispute.
4. **Review:** the payer either signs acceptance or opens a precise objection. Responding to a dispute freezes the evidence snapshot and requests GenLayer assessment.
5. **Settle:** verified approval permits oracle arbitration and fulfiller collection. A verified rejection follows the signed refund policy. An indeterminate result enters manual review and cannot authorize release.

The browser never manufactures a decision or payment confirmation. The Worker authenticates participants, checks exact agreement versions and evidence bindings, and verifies transaction receipts before advancing the journal.

## How to use the app

### Before you begin

Use two distinct Ethereum wallets for the payer and fulfiller. Thesmia uses a separately configured oracle wallet for arbitration. Your wallet needs Sepolia ETH for transaction fees, and the payer needs at least 1 Sepolia test USDC. Payments currently have a fixed 1 test USDC amount; the app does not use mainnet funds. Test tokens must match the configured [Sepolia USDC address](docs/product-network.md).

Choose **Explore demo** to inspect the dashboard, agreements, evidence, settlement receipts and activity journal without signing anything. The banner identifies the demo throughout. **Reset demo** restores sample records and clears saved views; it never resets Worker records. The completed hosted case links to the published replay with actual hashes; other demo records are illustrative.

### Create and fund an agreement

1. Select **Open my workspace** or **Connect wallet**. Choose a browser wallet or WalletConnect. Approve Sepolia, then sign the one-time Worker authentication challenge. Connecting alone never funds an agreement.
2. Select **New agreement**. Enter the fulfiller's full wallet address, task and deliverables. Continue to observable acceptance criteria, evidence requirements and a dispute procedure. Choose a future delivery deadline and a later escrow expiry. Review the payment and refund policy, then **Save draft**.
3. Open the draft and choose **Sign and propose**. The wallet signs the version and terms hash. **Revise terms** creates a new draft version and requires new signatures. The fulfiller address is fixed for that record.
4. The fulfiller connects with their own wallet, opens the proposal under **Agreements**, and chooses **Accept & sign** or **Decline proposal**. The role selector only changes the view; the authenticated wallet determines which actions are permitted.
5. The payer returns to the accepted record and chooses **Approve test USDC**, then **Fund escrow** once the approval is verified. Review each wallet transaction. If the record is still pending, use **Refresh verified status** and allow the Worker to verify it before proceeding.

### Deliver, review and settle

6. The fulfiller opens the funded record and chooses **Submit fulfilment**, entering a completion statement and delivered references.
7. Before the evidence snapshot closes, choose **Submit evidence**. Public evidence requires `owner/repository`, a full lowercase 40-character commit SHA and a file path, PR number or CI run ID. The Worker fetches and hashes the bytes; unavailable or mismatched sources stay visible as unavailable. Automatic adjudication currently supports one to three verified raw GitHub files, each at most 12,000 bytes; PR/CI metadata, larger files or other material may require operator review. Private files up to 256 KiB are participant-only and may require manual review. Attach every item you want assessed **before the payer opens a dispute**. Evidence cannot be added to a frozen dispute.
8. The fulfiller chooses **Attest fulfilment** and confirms the Sepolia transaction. After verification the payer reviews the Overview, Evidence, Payment and Timeline tabs. Preview and download verify the retrieved bytes against the recorded hash.
9. If the payer accepts the work, choose **Accept fulfilment** and sign. Otherwise choose **Open dispute**, identify the unmet requirement, and submit the objection. The fulfiller then chooses **Respond to dispute**. This freezes the response and requests assessment. For each new agreement, the operator must authorize its ID for capped Studio-dev fees in the [deployment configuration](docs/operations.md) before submission can proceed. The record shows pending work and its reason while authorization or finality is outstanding; it does not fabricate an immediate result.
10. For a verified approval, the configured oracle chooses **Authorize release**, then the fulfiller chooses **Collect payment** after arbitration is verified. For a rejection-enabled refund, the payer records the refund claim, the oracle authorizes it, and the payer executes the refund. With an expiry-only policy, the payer can reclaim an uncollected escrow after expiry. An indeterminate decision requires operator review; oracle recovery preserves the prior decision and frozen input.
11. Confirm the Worker records **Settled** or **Refunded**, and inspect the receipts in **Payment** or **Settlements**. A broadcast hash alone does not prove settlement.

### Sessions, navigation and recovery

- Reloading restores the wallet connection and the existing signed Worker session while it remains valid. Worker sessions expire after one hour; an expired session needs a new challenge signature. The visible **Disconnect** control clears the saved sign-in and wallet transport. Switching account or network clears authentication.
- Search, saved views, local archive controls (per wallet on this browser), bulk JSON export, CSV receipts and the command palette help navigate the journal. Press `Ctrl+K` or `⌘K` to open the palette and `Escape` to close a record or dialog. Theme and sound preferences are saved locally; light mode is the default.
- A payment stays pending until verified. If the wallet broadcast a transaction but its hash was not tracked, use **Recover transaction hash** with the exact hash from that reservation in wallet history. Reuse the existing reservation. The [operations runbook](docs/operations.md) covers signer setup, indeterminate decisions, unavailable services and transaction recovery.

## Completed reference case

The completed case used a deployed Cloudflare Worker and D1 database. Two same-key requests were sent together in each of five rounds; authenticated lookups and an independent D1 audit found one persisted order per key. The payer disputed whether simultaneous client dispatch proved overlapping server execution. Counsel approved the work with limitations recorded. Both participants signed, 1 test USDC was funded, and the fulfiller received exactly 1 test USDC after arbitration and collection. This proves the deployed **reference service**. Its source was committed directly, without a dedicated fix pull request. The [case record](docs/hosted-order-adjudication.md) retains the evidence, decision and limitations.

## Implementation and local setup

| Component | Role |
| --- | --- |
| [Agreement workspace](https://thesmia.pages.dev) | Wallet-based acceptance, evidence, dispute, review and settlement UI |
| `app/` | Authenticated Cloudflare Worker API, D1 agreement journal and payment verification |
| `reference-orders/` | Separately deployed orders API and D1 store |
| `compat/studio-next/` | GenLayer contract compatibility, submission and readback tools |
| `fixtures/order-service/` | Reproducible deficient and corrected local retry cases |
| `evidence/reference-orders/` | Commit-pinned hosted probe, D1 audit, Counsel record and settlement replay |

The Pages frontend proxies `/api/*` to the agreement Worker at `https://arkhai-work-agreements.uhlor-metreome.workers.dev`. The order API has its own Worker and database. Payments and attestations use Ethereum Sepolia; adjudication uses GenLayer Studio-dev. This is a testnet demonstration.

The site root explains the product. The console design is used for both the explicitly selected demo and the authenticated workspace. Reown AppKit with the Wagmi adapter provides browser wallets and mobile WalletConnect. Drafts, signatures, fulfilment, evidence, objections, responses, payment reservations and receipt tracking use authenticated Worker routes. No browser timer can verify evidence, finalize a decision or settle a live payment.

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

`npm run check` runs the writing check and tests covering order retries, signed agreements, evidence binding, adjudication mapping and payment verification. The security command audits all three lockfiles, including the compatibility frontend. GitHub's [Check workflow](.github/workflows/check.yml) runs these gates on pushes and pull requests.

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
