# Operations and recovery

## Deployment

Dependency remediation on 28 November 2026 supersedes the historical Zod risk acceptance below. The operator CLI now uses `src/alkahest-operator.mjs` with Viem and retained Alkahest 0.7.2 ABI artefacts, rather than loading `alkahest-ts`. The optional Zod peer is locked to patched 4.6.7 within Abitype's supported range. The unused local GenLayer CLI was removed from the isolated SDK package, and the compatibility frontend pins Vite 8.4.0. Run `npm run check:security` to audit all three complete lockfiles, including development tooling. No audit exclusion or major-version override is used.

Cloudflare Pages serves the public Thesmia workspace at `https://thesmia.pages.dev`. The Pages Function proxies only `/api/*` to the unchanged Worker at `https://arkhai-work-agreements.uhlor-metreome.workers.dev`; the Worker remains the authenticated API and scheduled verifier. D1 database `arkhai-work-agreements` is bound as `DB`. The private Standard R2 bucket `arkhai-work-agreements-evidence` is bound as `EVIDENCE`. The Worker stores file bytes under the agreement ID and SHA-256. Only an authenticated participant can download them, and the Worker checks the digest on retrieval.

The deployment stays within the Cloudflare Free architecture. As checked on 25 November 2026, Workers Free permits 100,000 requests/day, 10 ms CPU/request, 128 MB memory and 50 subrequests/request; D1 Free permits a 500 MB database, 5 GB/account and 50 queries/invocation; R2 Standard includes 10 GB-month, one million Class A and ten million Class B operations/month. The application adds tighter limits: 400 KB JSON, 256 KiB private uploads, bounded external evidence reads, at most three automatic-adjudication references, short RPC timeouts and one leased job per scheduler pass. Monitor account usage and fail closed when a platform quota interrupts verification. [Workers limits](https://developers.cloudflare.com/workers/platform/limits/) · [D1 limits](https://developers.cloudflare.com/d1/platform/limits/) · [R2 pricing](https://developers.cloudflare.com/r2/pricing/)

Install the root dependencies with `npm ci` and the isolated SDK with `npm --prefix compat/studio-next ci --ignore-scripts`. Verify account and binding selection with `npx wrangler whoami`. Apply schema changes with `npx wrangler d1 migrations apply arkhai-work-agreements --remote` and deploy the backend with `npx wrangler deploy`. Deploy the frontend with `npm run pages:deploy`; that command names the separate Pages project explicitly and leaves the backend `wrangler.jsonc`, bindings and infrastructure names untouched. Verify Pages with `node scripts/check-hosted-app.mjs https://thesmia.pages.dev --read-only`. Omit `--read-only` only when a disposable acceptance-check agreement is explicitly authorised; the full mode creates an agreement but never submits a chain transaction.

The signed-message prefix remains `Arkhai Work Agreements` and historical acceptance messages remain bound to the Worker origin. Those strings are protocol compatibility identifiers, not public branding, and must not be renamed without a verified signature migration. The DPAPI vault name and Worker/D1/R2 identifiers are retained for the same operational-compatibility reason.

## Runtime configuration

| Binding | Purpose |
| --- | --- |
| `SEPOLIA_ORACLE_WALLET` | Public wallet address for the agreement's trusted Sepolia oracle. It must differ from the payer and fulfiller. |
| `SEPOLIA_RPC_URL` | Optional Sepolia provider override. Put authenticated RPC URLs in Worker secrets. |
| `SEPOLIA_MAX_GAS_WEI` | Authorised maximum per Sepolia action in base units. The Worker issues a capped quote before enabling payment. |
| `STUDIO_NEXT_OPERATOR_KEY` | Worker secret for the dedicated Studio-dev signer already authorised by the deployed supervisor. |
| `STUDIO_NEXT_MAX_FEE` | Authorised Studio-dev fee deposit per submission in base units. All pilot assessment calls use zero payable value. |
| `STUDIO_NEXT_FUNDED_AGREEMENT` | Explicit agreement ID, or comma-separated list of at most 20 IDs, whose assessments the dedicated test wallet is authorised to fund. Empty, wildcard or malformed configuration authorises no new submission. Existing submitted hashes can still be verified. |

Only the Studio-dev operator key belongs in the Worker. Sepolia payer, fulfiller and oracle wallets authorise transactions locally. Deployments and contract interfaces are recorded in the [network decision](product-network.md). The NLA adapter uses the four-field demand ABI from the pinned upstream `nla.ts`, with the canonical work agreement as the demand and Counsel as the adjudicator. [Pinned NLA source](https://github.com/arkhai-io/natural-language-agreements/blob/13cd580ef2417e20c0507dd22fabb719fdf4c75a/nla.ts)

For the funded Windows pilot, invoke participant lifecycle actions with `scripts/agent-pilot-actions.ps1 -Role <payer|fulfiller|oracle> -ActionsPath <json>`. The JSON contains only the action, public inputs and stable idempotency key. The wrapper decrypts the selected role credential only in memory, and the client verifies that the derived address is a participant before sending any action.

Settlement uses `scripts/agent-pilot-payment.ps1 -Step <arbitrate|collect>`. The operator client validates the accepted role address, Worker's reserved calldata and gas ceiling, records the signed hash before broadcast, and never replaces an ambiguous broadcast. The Worker's verifier independently binds arbitration to the actual fulfilment UID and NLA demand, then binds collection to the escrow, fulfilment and exact USDC transfer.

Do not invoke settlement from a raw Counsel verdict. Only the Worker's persisted `release_ready` state may reserve arbitration. Missing, uncited or inconsistent criterion findings map to `manual_review` even when the chain verdict says `approve`; no wallet command may bypass that state.

An indeterminate manual-review decision may be retried only through `retry-adjudication`, authenticated by the agreement oracle and bound to the exact prior Counsel transaction. The append-only revision stores the prior decision in `decisionHistory`; it reuses finalized Penumbra receipts and the unchanged frozen evidence hash, but submits a new input hash to the pinned structured Counsel supervisor. This action never edits or reinterprets the previous decision.

Structured recovery is pinned to supervisor `0x128fE3C122B87aFa280C7E29618401AE17760a23`, deployment transaction `0x6f504602ae643087f81aeaf870e46aaf9e67be83ab09fbba32935d23946fe49f`, and policy `counsel-structured-2`. The source-level output validator requires a unique one-based criterion, explicit result, non-empty finding and limitation, and at least one exact supplied evidence URL. The Worker resolves those URLs back to frozen evidence IDs and content hashes before mapping an outcome.

The funded pilot's retry finalized as `FULFILLED` in transaction `0xd3a89a2bd7eee0944dd143634cc49980740b4a276ccb900df63e831768d144ce`; the Worker alone converted that verified result to `release_ready`. Arbitration and collection then reused their private journals through delayed finality. Never delete or replace those journals while a transaction is pending. A pre-reservation RPC failure is safe to retry because it creates no job or signature; after signing, recovery must reconcile the recorded hash. The live recovery run also verified that D1 retained the arbitration job across a Worker deployment and that concurrent pollers produced a single verified revision.

Run `npm run check:security` before releases. It audits the root, isolated Studio-dev SDK and compatibility frontend, including development dependencies. All three current trees report zero vulnerabilities. CI enforces this gate. Do not replace it with a production-only audit or suppress findings with dependency exclusions.

The 25 November bundle inspection and temporary risk acceptance describe the previous dependency tree. On 28 November the vulnerable SDK dependency was removed after direct-Viem ABI, wallet gas-cap, journaling and receipt compatibility checks passed. The supported optional Zod peer resolves to patched 4.6.7. Keep the narrow adapter and ABI provenance in `src/abi/README.md` when upgrading; no protocol-library downgrade or incompatible Zod override is required.

The live revision-19 `manual_review` event is the protected-outcome proof: retain its D1 snapshot, finalized Counsel transaction and the historical Sepolia block showing an active funded escrow. Do not attempt to recreate it or reinterpret the later settlement as evidence that the original fail-closed transition was ineffective.

Do not use the settled pilot for expiry reclaim. Its escrow is already revoked by collection. The separately authorised expiry case is `c8ac5dfc-1399-4434-a066-86f0f6086040`, journal prefix `handover-expiry-20261128`. Resume its original journal. A qualifying live run waits for actual expiry, signs once with its payer, preserves the original hash through finality and independently proves revocation plus the exact token return. See the current finalisation log for its verification status.

Hosted rejection-refund agreements require both parties to sign the `rejection-refund` settlement policy. A verified bound Counsel rejection permits the payer's refund claim, a separate oracle authorisation and the payer's final collection. The frontend exposes those actions only to the corresponding role and persisted state. The hosted Worker enables that policy and restricts new funded Studio-dev assessments to the explicit allowlist in `wrangler.jsonc`; it does not grant every new agreement access to the operator's assessment funds. The authorised new hosted case is `3bf23ef6-f60a-4e18-b664-53e664f18e69`, journal prefix `handover-rejection-20261128`.

On Windows, the DPAPI case wrapper starts Node 24 with `--use-system-ca`, and each payment child process receives the same explicit flag. This uses the installed Windows trust roots for RPC TLS validation without changing the caller's environment or disabling certificate verification. Read-only verifier commands can use `node --use-system-ca` on the same machine. A TLS failure never justifies replacing a submitted transaction hash.

Run `node scripts/check-settlement-readiness.mjs <public-wallets.json>` before attempting a live case. The JSON contains only the public `payer`, `fulfiller` and `oracle` addresses. The script reads the configured networks, Sepolia deployment code, USDC decimals and balances, and the Studio-dev supervisor's authorised signer and balance. Exit code 2 indicates an unmet funding or signer requirement. The Worker separately enforces the configured fee limits.

## Recovery

- **RPC timeout or pending finality.** Keep the job and transaction hash. The Worker defers the next attempt and the scheduled job resumes after the delay. Use the agreement's refresh control for a new read.
- **Sepolia hash missing.** Use the signing wallet's history and enter the original transaction hash in the agreement. The verifier checks the signer, exact call, gas limits, canonical block and expected effects. Confirm a final revert before reserving another attempt. A wallet rejection with no hash leaves a reservation that needs operator review.
- **Studio-dev broadcast outcome unknown.** Compare the signer history with the saved operation and case, then attach the known hash as the agreement oracle. The Worker validates finality and calldata before persisting the result.
- **Manual review.** Inspect the frozen evidence and disputed criterion. No automatic payment action follows this state. A payer may use the verified expiry reclaim path when the escrow qualifies.
- **Worker restart or redeployment.** Keep the same D1 and R2 bindings. Jobs retain the lease, intent, hash and next-check time across Worker restarts. Use additive migrations and verify the existing record with the participant wallet before sending another transaction.
- **Correlation and audit.** API responses include `X-Request-Id`. Persisted transitions expose their idempotency request key and SHA-256 request hash to agreement participants. Error logs use structured fields and never include request bodies, session tokens or signing material.

## Pilot scope

The Worker reads public GitHub PR and CI metadata for an exact commit and checks these artefacts separately from the immutable evidence passed to Counsel. Automatic adjudication requires up to three short, commit-pinned public files. Private, inaccessible or changed evidence goes to manual review. The existing supervisor's unstructured findings are accepted for automated settlement only when the Worker can validate each criterion and its evidence references.

## Agent-operated Sepolia fulfilment

The interactive workspace delegates Sepolia signing to the injected browser wallet. Agent-operated flows use the existing DPAPI-protected role wallet through the local operator scripts. The Worker reserves a capped transaction and verifies the tracked receipt. Its Studio-dev operator secret signs only Studio-dev submissions.

For unattended fulfilment, the agent opens the exact accepted fulfiller from the Windows DPAPI vault. The client validates the signer, network, gas balance and reserved call, records the signed hash before broadcast, and attaches the original hash to the same job. If a reservation already exists, reconcile its broadcast history before another attempt. The Worker advances the agreement to under review after it verifies the finalized receipt and the attestation's escrow reference and canonical fulfilment bytes.
