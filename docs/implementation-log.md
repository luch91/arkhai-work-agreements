# Implementation log

## 2026-11-25 protected outcomes and dependency review

Acceptance was checked against the uploaded Agent Work Agreements and Fair Payment Settlement handover v2, SHA-256 `84d5fdaec11fbbbca93e8b9a718b8855f198c04cc26f61538dae7df8705e30a4`. Its negative-path gate accepts rejection/refund or an undetermined outcome that stops automatic settlement, and separately states that an undetermined or unverifiable case must preserve escrow and enter manual review.

### Live manual-review protection

Production D1 revision 19 was independently re-read. At `2026-11-25T09:16:49.175Z`, `system:verifier` persisted action `verified:assessment`, state `manual_review`, outcome `INDETERMINATE` and reason `Criterion-level findings require manual review.` The bound evidence hash was `0x746d0881b405c02e6ed30a7a781d0c8c24d71e1ea0f9817dce25f693722713b0`.

Studio-dev transaction `0x79fb21396018bb7e73735a7a8a746737d9e270a461af61ff0c0549d14b689645` was independently read through the GenLayer client. It is `FINALIZED / FINISHED_WITH_RETURN`, targeted supervisor `0x80dEDa3378c4a7C526D24642b005D92B868418c8` and was sent by authorised signer `0x762FF3b1946cc7e2bedC746c649A7CDF2D47A9f2`. The supervisor stored raw verdict `approve`, but returned uncited prose findings. The Worker did not reinterpret that output as release authority.

Historical Sepolia state at block 12208623, timestamp `2026-11-25T09:16:48Z`, independently showed escrow UID `0xd30cd42f4526902cf1ad216410a78c2286360436766e84b204723e988f5c4a93` with revocation time zero. The escrow contract held 1,000,000 USDC base units and the fulfiller held zero. Revision 19 had no arbitration or collection receipt. This is live evidence that an unverifiable decision stopped settlement and preserved the funded escrow. It satisfies the handover's indeterminate/manual-review protection scenario. The later, separately authorised structured retry does not erase this append-only event.

### Expiry reclaim investigation

The active Sepolia escrow contract has deployed bytecode and exposes `reclaimExpired(bytes32)`. The application restricts reservation to the payer, checks expiry against the latest Sepolia block, applies the gas ceiling and independently requires a finalized matching transaction, escrow revocation, the exact 1,000,000-unit USDC transfer to the payer and a block timestamp at or after expiration.

The existing pilot cannot supply a reclaim receipt. Its expiry is `2026-11-29T19:40:20Z`, but collection already revoked the escrow at `2026-11-25T10:31:12Z`; a read-only reclaim simulation now reverts with `UnauthorizedCall()`. Reclaiming it would be both impossible and contrary to preserving the settled record.

The automated separate fixture verifies payer-only reclaim intent for an expired `refund_ready` case and blocks oracle arbitration. This establishes application authorization and calldata construction, not a live token refund. A live expiry-reclaim proof requires a distinct funded, uncollected escrow with a defined expiry, the payer signer, test USDC and Sepolia gas. Creating or funding that case requires separate approval under the current spending restriction.

### Zod advisory investigation

`npm audit --omit=dev` reports high-severity [`GHSA-mrhx-c7xc-m3w5`](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) / `CVE-2023-54404`: oversized failing collections can cause uncontrolled memory consumption. The installed path is `alkahest-ts@0.7.2 -> zod@3.25.76`; all Zod releases below 4.6.6 are affected.

The latest published `alkahest-ts@1.1.2` [still declares `zod ^3.25.76`](https://github.com/arkhai-io/alkahest/blob/main/sdks/ts/package.json), so upgrading Alkahest alone does not remediate the advisory. npm's proposed `alkahest-ts@0.3.1` downgrade crosses the SDK's compatibility history and would regress the pinned integration. Forcing Zod 4 also violates Alkahest's declared range and risks type and runtime differences in `decodeZod` and bundled exports.

The deployed Worker does not import `alkahest-ts` or Zod. The SDK is used by local operator and compatibility scripts, and the repository does not call `decodeZod`, so the advisory is present but not exposed through the hosted request parser. The preferred fix is an upstream Alkahest release supporting Zod 4.6.6 or later. A second supported route is to finish validating the existing direct-Viem payment adapter and remove the SDK from operational dependencies. Either route requires the complete payment ABI, signer, settlement and receipt suites before release.

No demo, new agreement, funding, wallet transaction, dependency override or downgrade was performed during this review. The machine-readable evidence is in [`pilot-protected-outcomes-verification.json`](../compat/studio-next/evidence/pilot-protected-outcomes-verification.json).

## 2026-11-25 requirements traceability phase

Every applicable handover section is mapped in [`requirements-traceability.md`](requirements-traceability.md). Production D1 was read without mutation: revision 25 remains `settled`; revision 19 remains a distinct `INDETERMINATE` / `manual_review` event; all seven pilot jobs retain their original verified hashes. `verify-pilot-settlement.mjs` independently re-read finalized Counsel transaction `0xd3a89a2bd7eee0944dd143634cc49980740b4a276ccb900df63e831768d144ce`, arbitration `0xebb8bc43b9af61409aae9e6b8f01c08b896def490fc950b369086dd0a38e2250`, collection `0xba3831bf3d41cea1b77f7b8ed49289793769f80c0889e98b5263522c968664e4`, escrow and fulfilment bindings, and the fulfiller balance change from 0 to 1,000,000 base units.

Application scenario coverage now binds the deliberately deficient report to the production decision adapter and payment gates. The reliable concurrent failure maps to `NOT_FULFILLED`, exposes only payer expiry reclaim, and blocks arbitration/collection. A contradictory approval over the same cited failure maps to `INDETERMINATE`. Tampered hashes, substituted citations and cross-agreement snapshot replay fail closed. These are deterministic fixture/application tests, not new funded transactions.

The workspace now presents explicit persisted overview, agreement details, agent activity, evidence, dispute, settlement and audit sections. Audit events expose their request key/hash, API responses include a correlation identifier, and unexpected errors use structured metadata without bodies or credentials. Browser automation could not be completed because the local computer-use kernel failed before navigation; source, direct HTTP assets and API health were checked instead. Automated accessibility and cross-browser proof remains outstanding.

The root suite passed 34 tests and the isolated Studio-next suite passed 6. The pre-phase commit `c819446ffafe3093dd045d045149453d52aa2b03` had successful main and compatibility CI runs `45607674613` and `45607674626`; the phase commit requires its own published CI evidence after push.

Source `fa89c30afa583910702b8459d9e4ee9a769942c2` was deployed without changing contracts, secrets or financial state. Wrangler independently reports deployment `337c52de-6aa5-49de-b65c-39cc9183744d`, version `f1936fa7-a555-488c-ad32-2944ec74e0b4`, created `2026-11-25T12:14:05.739121Z`. The version retains D1 `04ce5889-a221-4e00-8059-9ab1499cbfe9`, private R2, the pilot restriction, both fee ceilings and the two protected secret names. Direct HTTP reads returned health 200 with a request ID and the new lifecycle asset; D1 still returned revision 19 `manual_review` / `INDETERMINATE` and revision 25 `settled` / `FULFILLED`.

Published source `34f192e3f210ae3ec039573d0e6b1809e54be2f9` passed main CI run `45612880788` and manually dispatched compatibility run `45612966529`. The compatibility runner emitted a non-failing warning that the pinned checkout/setup actions internally target deprecated Node.js 20 while the job runs Node.js 24; updating those action revisions remains routine workflow maintenance.

The final frontend pass added one reusable, network-aware identifier control rather than per-screen ad hoc links. Agreement, escrow, fulfilment, evidence, Counsel, job and settlement identifiers are copyable; transaction links target the Sepolia or Studio-dev explorer as appropriate. Two static contract tests enforce the required lifecycle labels, copy capability and explorer bases. The root suite now contains 36 passing tests.

That frontend source was deployed as deployment `8b530b2e-6d58-4aee-93d2-ed90ae41849a`, version `ce342d2a-07ad-4333-b846-7cefbb2c4aed`, from `e646512e15a5d9c73aba2e81e74d1127c6870e68` at `2026-11-25T12:28:16.306316Z`. Direct HTTP reads verified both explorer bases, the evidence reference control, clipboard support, health 200 and a response correlation ID.

Published source `401eab73adb0a31d2e3e3c493efbf738bdeb408f` passed final main run `45614370580` with all 36 tests and final compatibility run `45614415461` with all 6 tests.

## Thesmia Pages identity

On 25 November 2026, the candidate list was checked in its required order through the authorised Cloudflare account. The first candidate, `thesmia`, was available and the Pages API created the exact project before any lower-priority candidate was considered. Production deployment `84557574-b5be-45f1-a8d5-dad712854eae` serves `https://thesmia.pages.dev` from source `6f5c677822a502258920d6c18237371b19beb264`; its immutable deployment URL is `https://84557574.thesmia.pages.dev`.

The new Pages Function proxies only `/api/*` to the existing Worker. Direct health reads from Pages and the Worker both returned `ready: true`, Sepolia chain `11155111` and Studio-dev chain `61997`. No Worker, database, bucket, contract, signer, agreement, escrow or transaction identifier changed. The historical `Arkhai Work Agreements` signed-message prefix, acceptance origin and DPAPI vault name are intentionally retained as compatibility identifiers.

GitHub Projects permission was refreshed with `read:project` and `project`, then all three accessible boards were inspected. Projects 1, 2 and 3 contain only `luch91/lab-agile-project` counter/catalogue work; none contains this repository or its deployment records, so no unrelated board was renamed. Repository metadata and project-facing documentation now identify Thesmia and the Pages URL. Hosted verification runs in read-only mode to respect the prohibition on creating another agreement.

The final local verification passed 37 root tests and 6 isolated Studio-next tests. The read-only hosted check returned the Thesmia title, matching chain IDs through the Pages proxy and an unauthenticated 401. An authenticated read using the recovered fulfiller signer independently verified both original acceptance signatures, revision 25 `settled`, six evidence records, the complete 25-event lifecycle and collection of 1,000,000 USDC base units to the accepted fulfiller. No agreement or financial operation was created. A later metadata re-read of D1, R2 and Worker secrets was rate-limited by Cloudflare with HTTP 429; the active Worker deployment list, successful proxied health and authenticated persisted-state read remained available, and the previously verified binding evidence is unchanged.

Published Thesmia source `7c109da279aa4756e01830ddfd4262c8a9c0f551` passed main CI run `45636542470`, read-only hosted verification run `45637498471` and Studio-next compatibility run `45637509530`. The hosted run targeted `https://thesmia.pages.dev` and did not invoke the agreement-creation branch.

## 2026-11-27 outstanding requirements review

The original v2 DOCX in Downloads matched the baseline SHA-256 in the traceability matrix. The [closure report](requirements-closure.md) maps every prior PARTIAL row to the controlling sections, actual verification and outstanding evidence. Section 1.1 permits the historical manual-review stop as the second outcome. Section 13.2 separately lists counterparty-accepted release and rejected/refunded outcomes. Those distinct live scenarios remain open under the current transaction restrictions.

Added repeatable Playwright runs for Chromium, Firefox and WebKit across desktop, tablet and mobile sizes, with fixtures for interactive states and read-only checks for public Pages and protected API responses. Local remediation commit `19889a9` improves header focus and form boundary contrast, announces session loading and exposes an agreement-fetch error. The first hosted attempts hit network restrictions. After connectivity returned, Pages health and the read-only smoke check passed, and the browser matrix reproduced the existing agreement-fetch error on the deployed assets. See the closure report for machine and manual evidence.

The serial checkout browser run passed 45 cases, with nine real-API cases skipped in local mode and zero failures. The hosted baseline run passed 27 cases and reported 27 failures, seven from the deployed error-state defect and 20 timeouts. Visual inspection of deployed screenshots confirmed the responsive header and the low-contrast focus outline. The code was committed locally. Published CI and verification of a release containing the fixes are still open.

`npm run check` passed the writing check and 43 tests. The Studio-dev compatibility test command passed six tests. Recovery coverage now verifies lease expiry, concurrent polling, RPC/finality delay, R2 write failure, and failures before and after the D1 settlement event commits. The deterministic refund verifier covers revocation, exact USDC movement and negative bindings without signing or broadcasting.

The pinned SDK and operator CLI remain intact. The proposed removal deleted the CLI and its independent ABI and fee-cap checks. Current npm metadata still shows a Zod 3 dependency for the latest Alkahest SDK. The production audit exited 1 for `GHSA-mrhx-c7xc-m3w5`. The dry-run Worker bundle had no Zod or Alkahest SDK markers. The [risk disposition](requirements-closure.md#zod-risk-disposition) records deployment exposure, mitigations and the outstanding owner decision.

No deployment, production record changes, financial operations or demo work occurred in this closure pass. The existing revision-25 funded settlement and revision-19 `INDETERMINATE`/manual-review evidence remain the historical live anchors.

## 27 November 2026, Pages release and §13.2 reconciliation

Published `19889a9` and `ae17d7a` on `main`. Main CI `46011321413` and Studio-dev CI `46011332150` passed 43 and six tests respectively. Published Pages deployment `c09c610f-1279-4b21-8af3-740a97415580` from `ae17d7a`. The public asset bodies matched the source. Read-only smoke and hosted browser CI `46011916890` passed, including 54 hosted tests. The original failures and 20 timeouts remain in the baseline report. The release Windows matrix had two different timeouts, with targeted pass and failure results retained in the closure report. The headed Chromium keyboard check confirmed 9.72:1 focus contrast and a visible wallet error. Native desktop access blocked Narrator verification.

Reverified revision 25 with the existing read-only settlement verifier. A D1 query confirmed revision 19 still recorded manual review and found one verified collection, zero direct work acceptances and zero verified refunds. Cases B and D have live evidence. Cases A and C have fixture evidence and owner-authorisation plans only. The root operator SDK remains pinned. The [closure report](requirements-closure.md) records the advisory decision, timeout investigation and release evidence. No Worker redeployment, production data write, financial action or demo preparation occurred.

## Phase one evidence and owner decisions

New dispute opens now commit the evidence list and case identifiers before a response is received. A later version 2 snapshot binds that opening hash and the response. Verification checks linked evidence and statements before assessment, and version 1 remains compatible for historical and already-open disputes. No D1 migration or Worker deployment was performed. Historical pilot evidence files are unchanged.

On Node 24.11.0, `npm run check` passed the writing check and all 43 root tests, including the extended dispute integration and evidence tests. Studio-dev compatibility passed all six tests, and Wrangler 4.166.0 produced the Worker bundle in dry-run mode. Read-only pilot replay verified revision 25, final Counsel approval and the same 1 USDC collection.

The owner explicitly requires rejection to enable the case C refund and temporarily accepts the documented local operator and CI scope of the Zod risk. The Zod advisory remains open. The current escrow path only reclaims after expiry, so case C still needs a compatible rejection-enabled path before any funding. The PR and exact-commit CI artefact gaps and the fresh pinned-fixture reproduction are recorded in the [closure report](requirements-closure.md#phase-one-evidence-and-owner-decisions). Narrator verification is still blocked by unavailable native desktop access. No financial operation occurred.

Added independent Check CI reproduction of the exact accepted order fixture and verified that GitHub has no PR or check run associated with its root commit. The source diff and later reproduction stay outside the original frozen evidence. Extended browser verification to capture live-region state before and after a held fixture request fails and to check keyboard focus after the error.

Phase-one code reached `main` at `35d8efa2f076f202fa8da9bc2701bf725acad07f`. Check CI `46019576765` passed 43 root tests and five pinned-fixture tests. Studio-dev CI `46019681262` passed. Browser CI `46019701715` passed 45 checkout cases and 54 hosted cases. All nine targeted checks against Pages passed. The manual Narrator listening check remains open. See the closure report for the Windows timeout and isolated repeats.

Closed the manual Narrator gate on candidate `c9ff731`. Wallet activation retains keyboard focus while pending and status updates use a stable live region. Process-specific Narrator audio confirmed the spoken wallet control, missing-wallet message, loading status and agreement-service error. The next Tab focused New. Phase one is complete. No financial action or production deployment occurred.

## Phase two testnet execution

The owner authorised Phase 2. The public read-only readiness probe verified both networks, the pinned deployments, test wallet balances and the Studio-dev signer. Hosted Case A `f64e2ef9-29d6-46f8-ba52-44fb8be83c06` was jointly signed and its exact token allowance transaction succeeded on Sepolia. An intermittent independent RPC timeout stopped the operator. The runner resumed with the same reserved hash and journal through the Pages API. This record is separate from the historical settlement.

Case C uses an opt-in signed mode composed from the existing Alkahest arbiter, escrow and EAS deployments. A fork pinned at canonical Sepolia block 12224993 verified payer collection before expiry, wrong-branch and wrong-recipient refusal, cross-escrow refusal, exact USDC transfer, revocation and refusal of a second collection. The release branch separately paid the fulfiller. The candidate verifies a final, bound rejection before creating a payer claim, then verifies both the claim and the independent oracle authorisation. Case C `04e3ebcc-798e-4ddc-aa34-d6d3c626e795` was created and signed in a local Worker with its own D1 and R2 storage. The assessment signer is scoped to that case. The deployed Worker remains pinned to the historical case. [Verification and transaction references](requirements-closure.md#phase-two-execution)

Case A's funding finalized and the hosted Worker recorded the verified 1 USDC escrow. Its subsequent fulfilment attestation and Case C's allowance succeeded on-chain and entered the finality wait with their original hashes. Main CI passed 46 root tests, Studio-dev compatibility passed six, and the browser rerun passed 54 checkout tests. The historical pilot verifier independently re-read the original settled outcome and a remote D1 query confirmed the protected manual-review record. [Live checkpoint](requirements-closure.md#live-checkpoint)

Case A advanced through verified fulfilment, Agent B's evidence and the payer's signed acceptance in hosted D1. Its oracle authorisation and Case C's funding succeeded on-chain and are awaiting finality. The Windows serial browser rerun at `2436044` passed all 54 checkout cases with nine hosted-only skips. [Live checkpoint](requirements-closure.md#live-checkpoint)

Case A reached settled at hosted revision 16 with a verified 1 USDC payout and one collection event. Case C recorded a verified Counsel rejection and payer claim. After an RPC timeout before authorization reservation, the runner resumed and submitted the oracle authorization. [Live checkpoint](requirements-closure.md#live-checkpoint)

Case C reached refunded at revision 20 in the isolated Worker. Independent replay bound the final Studio-dev rejection to the funded escrow and confirmed one Sepolia payer refund, an exact increase from 17 to 18 USDC and escrow revocation before expiry. Phase two is complete. [Case C replay](../compat/studio-next/evidence/phase-two-case-c-verified.json)

## 28 November 2026, Phase three hosted release

Released `bd9a83fe9af0a657ce40364d912d36b901c023fc` to the existing Worker and Pages project. The release retained the existing bindings, credentials, scheduler and configured fee caps. The authenticated Pages read matched both settled records, and all three protected D1 snapshot hashes matched the pre-deploy reads. Check and Studio-dev passed. The hosted matrix passed all 63 tests across the nine browser and viewport combinations on their first attempts. Headed keyboard and Windows Narrator verification passed on published assets. The original settlement reverified after deployment. [Phase three report](requirements-closure.md#phase-three-hosted-release)
