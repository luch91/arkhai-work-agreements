# Thesmia outstanding requirements verification

Reviewed on 27 November 2026 against `Agent_Work_Agreements_Fair_Payment_Settlement_Handover_v2.docx`. The original in Downloads has SHA-256 `84d5fdaec11fbbbca93e8b9a718b8855f198c04cc26f61538dae7df8705e30a4`, matching the matrix baseline. The checkout started at `c6c1281` with unpublished browser tests, recovery tests and an SDK removal proposal. Remediation and verification code is in local commit `19889a9`. See the [traceability matrix](requirements-traceability.md) for the all-requirements record.

## Pre-release evidence

| Outstanding requirement | Work and evidence | Remaining verification or decision at the time |
| --- | --- | --- |
| **Accessible and responsive frontend, §7 and closure assignment** | Added a reproducible 3-engine, 3-viewport Playwright matrix and CI artifact upload. A fixture API and inert wallet exercise sign-in presentation, protected-workspace visibility, draft validation and proposal/acceptance, persisted agreement details, evidence, disputes, pending and manual review, settlement and audit. axe checks tagged WCAG 2.0, 2.1 and 2.2 A/AA rules. `workspace.mjs` announces startup loading and distinguishes a failed session check from an agreement fetch error. | **PARTIAL.** Verify the current Pages build and repeat manual assistive-technology checks. Browser fixtures never supply live authentication, payment or evidence storage proof. |
| **Material test matrix and safe recovery, §§11, 13, 13.1–13.3 and 15** | `test/job-recovery.test.mjs` injects RPC failure, delayed finality, concurrent polling, expired Worker lease, a failed D1 event append, and a failed job update after a verified event. It checks the same hash and one settlement event. `app/jobs.mjs` routes a rejected completion write into the retry handler. `test/app-workflow.test.mjs` checks R2 upload failure and retry using the same request key. Existing suites cover altered terms, stale/wrong signers, cross-agreement replay, malformed findings and substituted receipts. | **PARTIAL.** The existing pilot proves disputed release and a protected negative outcome. The separate §13.2 counterparty-accepted release and rejected/refunded end-to-end cases do not have live receipts in this evidence set. The app advances jobs through authenticated polling and Worker scheduling. It has no webhook delivery path to simulate. |
| **Verified expiry reclaim, §§11 and 13.2** | `test/payment-recovery.test.mjs` calls the production verifier with synthetic RPC responses and independently encoded EAS/USDC logs. It checks exact payer transfer, revocation and finality and rejects wrong chain/contract/calldata/UID/recipient/amount and premature or missing revocation. Existing tests enforce the payer-only intent. | **PARTIAL.** The historical pilot was collected. Its escrow cannot provide a live reclaim receipt. §1.1 accepts a stop in place of a refund for the second outcome. §13.2 separately lists rejected/refunded coverage. A live reclaim remains outside this assignment's transaction authorisation. |
| **High-severity Zod dependency finding, closure assignment and §§13 and 17** | Rechecked upstream and audited the actual pinned tree. Restored the documented settlement CLI, gas-cap/journaling test and independent SDK ABI assertion from HEAD after finding the proposed removal deleted them. The Worker continues to use Viem directly. See the risk disposition below. | **PARTIAL.** Keep the finding open until upstream ships a supported patched dependency, a compatible replacement is proved, or the owner formally accepts the scoped residual risk. |
| **Final Definition of Done, §19, with §§1.1, 2.8 and 13.2** | Existing evidence covers draft/invitation and exact acceptance (revisions 1–3), funding and fulfilment, a real dispute, both Penumbra checks, bound Counsel finality and confirmed collection (revisions 21–25). The pinned order fixture demonstrates overlapping requests and the positive Counsel record supplies criterion findings. Revision 19 independently establishes the manual-review interruption. Existing evidence links and new recovery fixtures support auditability. [Live lifecycle](lifecycle-verification.md) · [Protected outcome](../compat/studio-next/evidence/pilot-protected-outcomes-verification.json) | **PARTIAL.** Retain the verified pilot. Remaining closure items are current hosted/manual browser evidence, the unreconciled §13.2 scenario evidence and dependency disposition. The §19 owner-facing deployed demonstration remains deferred by instruction. |

## Browser reproduction and evidence

Run with Node 24 and the locked packages.

```powershell
npm.cmd ci
npx.cmd playwright install chromium firefox webkit
$env:THESMIA_BROWSER_LOCAL = '1'
npm.cmd run test:browser -- --workers=1
Remove-Item Env:THESMIA_BROWSER_LOCAL
npm.cmd run test:browser -- --workers=3
node scripts/check-hosted-app.mjs https://thesmia.pages.dev --read-only
```

The local server binds to loopback and serves only checkout assets. In either mode, interactive tests intercept every workspace API request and refuse unrecognised mutations. The hosted-only case makes real unauthenticated GET requests to `/api/me`, the list and the historical agreement detail. Reports retain browser versions, viewports, axe results, screenshots and traces for failures under `artifacts/browser-local` and `artifacts/browser-hosted`. The workflow uploads artifacts and runs the hosted target on manual dispatch so a checkout can pass CI before Pages is updated. The viewport sizes are 1440×900, 768×1024 and 390×844.

The initial deployed attempts were blocked by network restrictions and a browser startup timeout. After network access was restored, Pages returned HTTP 200 with `ready: true`, payment chain 11155111 and decision chain 61997. `node scripts/check-hosted-app.mjs https://thesmia.pages.dev --read-only` passed the title, health and unauthenticated-access checks. The served workspace module SHA-256 was `ead0e00e7c59d1365b96d90885f358b6f7570f66fca50de22950c3d926adcf5a`. The deployed error-state test reproduced the old behaviour: a fixture API 503 was shown as a sign-in prompt and the status was not marked as an error. `workspace.mjs` corrects that locally. Prior published hosted verification is in [run 45637498471](https://github.com/luch91/arkhai-work-agreements/actions/runs/45637498471).

### Automated hosted run

`npm run test:browser -- --workers=3` ran 54 cases against Pages. The run started while the fixture harness was being finalised, so use it as deployed-baseline evidence. The product symptom was consistent in seven failures. The other 20 ended in browser, page, axe or request timeouts. [HTML report](../artifacts/browser-hosted-final/report/index.html) · [JSON results](../artifacts/browser-hosted-final/results.json)

| Browser | Version | Passed out of 18 | Failed |
| --- | --- | ---: | ---: |
| Chromium | 159.0.8154.6 | 15 | 3 |
| Firefox | 159.0 | 7 | 11 |
| WebKit | 27.2 | 5 | 13 |

Each project exercises the served frontend. Interactive lifecycle data is supplied by the fixtures. Real hosted checks cover the public shell and unauthenticated GET responses. Hosted confirmation of the fixes requires release of the local remediation and a rerun.

### Automated checkout run

Commit `19889a9` passed 45 cases with `THESMIA_BROWSER_LOCAL=1 npm run test:browser -- --workers=1`. Chromium, Firefox and WebKit each passed 15 cases, five per viewport, at the versions above. The nine real-API checks were skipped by design. There were zero failures, zero retries and 36 axe result attachments with no violations for the configured rules. The earlier parallel local attempts had browser subprocess crashes and timeouts. Running serially after restoring normal process permissions produced the clean result. [HTML report](../artifacts/browser-local-recheck/report/index.html) · [JSON results](../artifacts/browser-local-recheck/results.json) · [Console output](../artifacts/browser-local-recheck.log)

### Manual visual inspection

Inspected the deployed sign-in screenshots at [desktop](../artifacts/manual-review/desktop.png), [tablet](../artifacts/manual-review/tablet.png) and [mobile](../artifacts/manual-review/mobile.png) sizes with keyboard focus on the wallet button. The layout stayed readable, and the header stacked at 390 px without visible clipping. The deployed focus ring measured 2.87:1 against the adjacent header background. The local amber ring measures 9.72:1. The form boundary contrast against white rises from 2.04:1 to 3.93:1. Full keyboard walkthroughs with a real wallet, assistive-technology announcements, zoom/reflow and physical touch-device checks remain outstanding. The axe scans assess their configured WCAG rules and cover part of the accessibility requirement. [W3C evaluation guidance](https://www.w3.org/WAI/test-evaluate/)

### Controlling clauses

- §7 calls for “responsive layouts, accessible controls, explicit empty/error/loading states” and verified status from persisted state. The closure assignment adds WCAG 2.2 and a three-engine browser matrix.
- §11 requires “Verify finality, escrow state and token movement after execution” and resuming the existing transaction after a timeout. §13.2 separately requires an authorised refund for the rejected scenario and no automatic financial action for an undetermined result.
- §13.1 requires unit, adapter, contract, integration, security, end-to-end and failure tests. §13.3 specifies retention of commands, environment, commit, contract addresses, transaction hashes, finality and results. §15 calls for the full negative and recovery test matrix.
- The advisory disposition comes from the closure assignment. The v2 handover requires security and reliability in §13 and known limitations, dependency versions and test evidence in §17.
- §19 ties completion to overlapping same-key retry reproduction, the pinned implementation, deterministic evidence, criterion-level Counsel findings, a verified escrow action and owner access to the deployed evidence.

## Test commands and results

| Command | Observed result |
| --- | --- |
| `npm ci --offline --ignore-scripts` | Locked root install succeeded. Offline install output cannot establish current advisory status. |
| `npm run check` | Writing check passed. 43 tests passed, zero failed. The R2 failure fixture emitted the expected structured request-error record and the same-key retry passed. |
| `npm --prefix compat/studio-next test` | 6 passed, zero failed. |
| `python -m compileall -q compat/studio-next/contracts compat/studio-next/profile_tests` | Passed. |
| `npm --prefix compat/studio-next/frontend run build` | Passed with the existing large-chunk warning after installing the isolated frontend dependencies. |
| `node scripts/check-hosted-app.mjs https://thesmia.pages.dev --read-only` | Passed after connectivity was restored. |
| `node scripts/verify-pilot-settlement.mjs` | A fresh read-only replay stalled during the remote D1 read and was stopped. Existing signed and finalised receipts remain the historical evidence. |
| `npm exec -- wrangler deploy --dry-run --outdir artifacts/worker-bundle` | Produced `worker.js` and a source map. Wrangler could not write its user-profile debug log. Searching the JS bundle for `ZodError\|decodeZod\|alkahest-ts` found zero matches. |
| `npm audit --omit=dev --json` | Exit 1. Two related high-severity package entries for one advisory. |

## Zod risk disposition

- **Affected environments.** Root installs used for development, CI and the legacy local operator have `alkahest-ts@0.7.2 → zod@3.25.76`. `npm ls alkahest-ts zod` also shows Viem's `abitype@1.2.3` sharing the same optional peer. `npm audit --omit=dev --json` exits 1 with two linked high-severity package entries for one advisory. The advisory describes resource exhaustion during collection validation and lists 4.6.6 as the patched version. [GitHub advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5)
- **Upstream and compatibility.** `npm view alkahest-ts version dependencies repository --json` returned 1.1.2 with `zod: ^3.25.76`. Forcing Zod 4 crosses the SDK's declared range. npm's 0.3.1 suggestion would undo the pinned SDK contract and requires separate compatibility evidence. Using the current Worker adapter as the only SDK-removal test would leave the standalone CLI's legacy case format, signing, journal and predecessor verification untested. The SDK remains pinned. [Upstream package manifest](https://github.com/arkhai-io/alkahest/blob/main/sdks/ts/package.json)
- **Public runtime exposure.** The checked-in Worker entry uses the direct Viem payment adapter, Pages serves static workspace assets and proxies API calls, and the root operator CLI is the production-source importer of `alkahest-ts` in this checkout. A current dry-run Worker bundle and the prior published evidence contain no Zod or Alkahest SDK markers. Asset and bundle inspection reduce concern about hosted reachability. The package advisory remains present for local installs.
- **Mitigation and residual risk.** Keep the CLI limited to trusted local signed case files, avoid placing SDK schema helpers behind a request or evidence ingestion route, retain input size limits and recheck both the lockfile and Worker bundle before release. Local operator or CI availability remains exposed if future tooling passes untrusted unbounded collections to affected validation. No owner acceptance has been recorded. The owner can accept this limited risk explicitly while keeping the finding tracked, or require compatible remediation before release.

The preceding sections retain the pre-release evidence from `ae17d7a` and its predecessor. The release and lifecycle checks below supersede their open release status.

## Published remediation

Both `19889a9` and `ae17d7a` are on `main`. The release source is `ae17d7acb9ca795eb96e964e8245cbe7482ba6c9`. `workspace.mjs` announces loading, flags a failed session check and retains the authenticated session when the agreement list request fails. `style.css` sets an amber header focus outline and a darker form border. The first commit also added recovery coverage and routed failed job-completion writes into retry. Cloudflare still reports Worker version `ce342d2a-07ad-4333-b846-7cefbb2c4aed` at 100%. The recovery code in the backend Worker remains source and CI evidence for this Pages-only release.

| Check | Observed result |
| --- | --- |
| Windows 11, Node 24.11.0, `npm run check` | Writing check and 43 tests passed. [Main CI 46011321413](https://github.com/luch91/arkhai-work-agreements/actions/runs/46011321413) reproduced the suite with locked packages on Ubuntu. |
| `npm --prefix compat/studio-next test`, Python compilation and isolated frontend build | Six tests passed, Python compiled and frontend built with the existing chunk-size warning. [Studio-dev compatibility CI 46011332150](https://github.com/luch91/arkhai-work-agreements/actions/runs/46011332150) passed the same checks at the release SHA. |
| `THESMIA_BROWSER_LOCAL=1 npm run test:browser -- --workers=2` | 45 passed across three browsers and three viewports. Nine hosted-only API checks skipped as designed. [Browser CI 46011321640](https://github.com/luch91/arkhai-work-agreements/actions/runs/46011321640) passed. |
| `npm run pages:deploy -- --commit-hash ae17d7acb9ca795eb96e964e8245cbe7482ba6c9 --commit-dirty=false` | Production Pages project `thesmia` published deployment `c09c610f-1279-4b21-8af3-740a97415580`. Two changed files and the unchanged proxy configuration were uploaded. [Immutable Pages deployment](https://c09c610f.thesmia.pages.dev) |
| `node scripts/check-hosted-app.mjs https://thesmia.pages.dev --read-only` | Passed title, health, proxy and unauthenticated access checks. Published `workspace.mjs` SHA-256 `f3ac6d73ebe9b3dcca954021f244a2e1e3e7f0546759bfae3e0b9efb324cba50`. Published `style.css` SHA-256 `fe78a225008e916ebbe7069ebf66f6ed4cf759e06ea7d24a3a6cbe825258daba`. Both bodies match the checked source. |
| Ubuntu hosted `npm run test:browser` | 54 passed, zero failures or retries. Nine engine/viewport projects passed the agreement-loading regression, covering all seven original symptom failures and both timeout projects. [Hosted CI 46011916890 and artifact](https://github.com/luch91/arkhai-work-agreements/actions/runs/46011916890) |

### Keyboard and assistive technology

In headed Chromium 159.0.8154.6, the read-only keyboard check used Tab to reach “Sign in with wallet” and Enter to activate it without a wallet at 1440×900, 768×1024 and 390×844. The focus indicator was visible and measured 9.72:1 against the header, up from 2.87:1. The wallet error was visible at each size. Chromium's accessibility tree exposed the button name, headings and polite status region. Screenshots and results are available with the [keyboard probe](../artifacts/next-release/keyboard-check.mjs) and [observations](../artifacts/next-release/keyboard/observations.json).

Manual screen-reader verification remains **PARTIAL**. Windows Narrator 10.0.22621.818 is installed. The native desktop pipe failed before window selection, so speech output could not be observed. Chromium's tree shows expected platform semantics. The pending procedure in desktop Chromium is to turn on Narrator scan mode, use H to review the title and workspace headings, Tab to the wallet control, activate it with Enter and listen for the missing-wallet message. Then repeat with a fixture session and deliberate agreement-list error, recording the spoken status and where focus lands. No live wallet or financial action is needed. [Microsoft Narrator scan-mode guide](https://support.microsoft.com/en-us/accessibility/windows/narrator/chapter-3-using-scan-mode)

### Historical timeout investigation

The original JSON and traces remain under `artifacts/browser-hosted-final`. The original JSON SHA-256 is `32111792d0dd60931f9634ed1d876895dfd8f026630e630496966169c0e03dd5`. The 20 outcomes below were timed out in that run, including a Firefox mobile case that also exposed the agreement-loading symptom. Each group names the cases rerun by the new matrix.

| Stage | Historical timed-out projects | Count |
| --- | --- | ---: |
| Protected API read | Firefox desktop and all WebKit sizes | 4 |
| Anonymous shell and accessibility scan | Firefox tablet/mobile and WebKit desktop | 3 |
| Settled lifecycle | Firefox mobile and WebKit desktop/mobile | 3 |
| Draft, proposal and acceptance | Firefox tablet/mobile and all WebKit sizes | 5 |
| Keyboard, wallet error and list recovery | Firefox tablet/mobile | 2 |
| Evidence and pending settlement | Firefox tablet/mobile and WebKit desktop | 3 |

The raw errors identify request timeouts, navigation waits, axe evaluation and interaction or overall test deadlines. The baseline was run with three workers while the fixture harness was being finalised. Comparing the old and new JSON by test title and browser project confirmed all 20 original timeout cases passed in both the new Windows matrix and Ubuntu hosted CI. The baseline results remain failures. The original infrastructure cause is not proven from the traces.

The new serial Windows matrix returned 52 passes and two different timeouts. Chromium desktop hit the 20-second deadline on the protected list GET. A dedicated repeat returned 3/3 passes. Direct probes at the public alias, immutable deployment and Worker origin returned 401 for each of the three protected routes in 224–1294 ms. These observations confirm access control and leave the isolated timeout's transport cause unknown.

Windows WebKit tablet resolved “Add evidence” to a button but exceeded the action deadline while waiting for stability. A dedicated repeat at the standard deadlines passed 1/3. The two repeat failures reached the 45-second overall deadline at later stages. Traces showed navigation up to 11.8 seconds and individual browser evaluations up to 4.7 seconds. Both instances of a 90-second diagnostic passed in 19.1 seconds total. Once concurrent setup had finished, a fresh isolated repeat at the original deadlines passed 2/2 in 9.4 seconds. This supports a runner timing explanation. The baseline and repeat failures remain recorded, and the exact cause is unconfirmed. [Windows matrix](../artifacts/next-hosted/results.json) · [Protected-read repeat](../artifacts/next-release/timeout-recheck/results.json) · [Direct probes](../artifacts/next-release/protected-read-diagnostics.json) · [WebKit repeat](../artifacts/next-release/webkit-timeout-recheck/results.json) · [WebKit budget diagnostic](../artifacts/next-release/webkit-budget-diagnostic/results.json) · [Isolated WebKit repeat](../artifacts/next-release/webkit-isolated-recheck/results.json)

## Section 13.2 end-to-end cases

| Case | Status | Evidence and boundary |
| --- | --- | --- |
| A. Successful fulfilment | **PARTIAL** | The domain and adapter support evidence submission, payer acceptance of the bound terms/fulfilment/escrow and oracle-authorised collection. The deployed D1 action count found no `accept-work` event, and its one verified collection belongs to B. A therefore lacks live direct-acceptance and collection proof. |
| B. Disputed fulfilment, approve | **COMPLETE** | Revision 25 is `settled`/`FULFILLED`. The retained lifecycle report binds Penumbra records 1 and 3 and the frozen evidence hash to final Counsel approval. A fresh `node scripts/verify-pilot-settlement.mjs` re-read the agreement, checked Counsel input hash and receipt finality, and matched exact arbitration, collection and recipient balance. See the transaction references below. |
| C. Disputed fulfilment, reject | **PARTIAL** | A fresh Studio-dev read verified final `reject` bound to the retained deficient-fix input with synthetic escrow and fulfilment UIDs. Deterministic tests verify structured rejection mapping, blocked release and payer-side expiry receipt verification. Deployed D1 had no verified refund. The pinned adapter's refund action calls `reclaimExpired(bytes32)` at expiry, with eligibility based on the payer and escrow state. A rejection does not unlock an early refund, and expiry reclaim alone cannot prove the binding to a rejection. |
| D. Undetermined result | **COMPLETE** | D1 re-read revision 19 as `manual_review`/`INDETERMINATE`. Counsel output finalized but failed the structured binding check. A fresh historical Sepolia read at block 12208623 confirmed unrevoked escrow with 1,000,000 base units of USDC and zero recipient balance. The retained revision shows neither settlement receipt. The later approval and collection are recorded in separate revisions. A payer's eligible expiry reclaim is a separately authorised action. |

[Read-only rejection and protection recheck](../artifacts/next-release/reject-and-protection-recheck.json)

An in-memory Node 24.11.0 acceptance probe at the release SHA appended a fixture evidence record and signed the payer message with an ephemeral local key. It rejected an incorrect role, changed escrow UID and expired acceptance, and required arbitration before enabling collection with the matching escrow and fulfilment UIDs. The probe exercised domain and calldata logic without storage or chain writes. [Fixture result](../artifacts/next-release/direct-acceptance-fixture.json)

Deployed D1 had four agreement heads: one settled and three accepted without escrow. All three accepted heads were within their deadline and expiry windows at the time of the read. Reuse requires a matching purpose, both parties' consent and explicit authority to fund that specific record. The plans below assume a separate test agreement if no existing record is suitable. The configured Sepolia oracle wallet is `0xEb33609f717534E23Bd9F7A5aecAc0C532d22F02`. The verified pilot Studio-dev submitter was `0x762FF3b1946cc7e2bedC746c649A7CDF2D47A9f2` at the structured Counsel supervisor. Check that authorisation again before using a new case. The configured maximum per Sepolia transaction is 100,000,000,000,000 wei and the Studio-dev assessment step cap is 1,000,000,000,000,000 base units. Owner approval must name the wallets, case scope and maximum total fees.

### Historical transaction references

- B, Penumbra on Studio-dev 61997: Dissensus `0xfd5488d074e7bd0469bb3ab1827be3579bd5ea3e9b769d735445b1325ab6aef0`, Escalating Verdict open `0x5c561f0e217d5990146bf12cdbba5077ca7259351d82f2d1e994e2efae211e4e` and resolve `0x18c3f92f6f53557be8fc12b132922298f6f3946a4b2c872888beee33e54dd839`. [Lifecycle evidence](../compat/studio-next/evidence/pilot-lifecycle-verification.json)
- B, Counsel supervisor `0x128fE3C122B87aFa280C7E29618401AE17760a23`: transaction `0xd3a89a2bd7eee0944dd143634cc49980740b4a276ccb900df63e831768d144ce` was `FINALIZED`, bound to input hash `0xa629c3560fa33e4c04d9797fb7d0802e8d86d0f94bfc1001894aa8dcd8798d1e`.
- B, Sepolia 11155111: canonical finalised arbitration at block 12208879 and collection at block 12208979. The independent verification confirmed escrow revocation and the fulfiller balance increase from 0 to 1,000,000 base units (1 USDC). [Arbitration receipt](https://sepolia.etherscan.io/tx/0xebb8bc43b9af61409aae9e6b8f01c08b896def490fc950b369086dd0a38e2250) · [Collection receipt](https://sepolia.etherscan.io/tx/0xba3831bf3d41cea1b77f7b8ed49289793769f80c0889e98b5263522c968664e4)
- C, Studio-dev synthetic adjudication `0x9b5d2fea8bb1d579618a7e6e7c243eb6648579e844b5f6e254d9e6bec042f83f`, `FINALIZED`/`FINISHED_WITH_RETURN`. D, real revision-19 Counsel receipt `0x79fb21396018bb7e73735a7a8a746737d9e270a461af61ff0c0549d14b689645`, `FINALIZED`/`FINISHED_WITH_RETURN`, failed evidence-reference validation. [Deficient-fix evidence](../compat/studio-next/evidence/deficient-fix.json) · [Protected outcome](../compat/studio-next/evidence/pilot-protected-outcomes-verification.json)

### Execution plans awaiting owner authorisation

The case C plan below predates the owner's phase-one refund decision. The decision and revised prerequisites in [Case C refund requirement](#case-c-refund-requirement) govern any future execution.

- **A:** Nominate the payer (Agent A), fulfiller (Agent B), and configured Sepolia oracle wallet. Authorise one distinct test agreement, exactly 1 USDC on Sepolia and itemised ETH gas for payer token approval and funding, fulfiller attestation, oracle arbitration and fulfiller collection. Read-only preflight verifies chain 11155111, token `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, escrow `0xB2c808911E84E80156101983897Da7c80e13cB47`, six decimals, intended roles and gas caps. Set sufficient expiry headroom for finality. Start the release phase only with a funded, unrevoked escrow and verified fulfilment in `under_review`. Agent B uploads bound evidence, Agent A signs the bound `accept-work` message, the configured oracle records a positive arbitration, and Agent B collects on the same UID. Retain the acceptance revision and signature, finalised arbitration and collection, exact USDC transfer and recipient balance, and EAS revocation. Use an independent Sepolia RPC read and compare the verified D1 event.
- **C:** Nominate distinct payer, fulfiller and configured oracle roles, the existing authorised Studio-dev submitter, a distinct test agreement, exactly 1 USDC on Sepolia and itemised ETH and GEN limits under the configured caps. The deployed `STUDIO_NEXT_FUNDED_AGREEMENT` restriction currently allows only the historical pilot. A new assessment needs a separately approved isolated configuration for the new case. Keep the current production restriction and contracts intact in the meantime. With a funded, active escrow and pinned deficient evidence, submit the dispute for Penumbra and bound Counsel adjudication on Studio-dev 61997. Require final structured rejection tied to the actual agreement, evidence, escrow and fulfilment UIDs. Confirm `refund_ready` and no release. Confirm with the owner that post-expiry payer reclaim meets the intended rejection/refund timing. The existing contract supports only that refund path in the application. After expiry, the same payer may sign `reclaimExpired` only with explicit authorisation and a successful read-only simulation. Verify finality, exact 1-USDC transfer and payer balance change, revocation of that UID and a single `refunded` event. If rejection itself must enable an immediate refund, a compatible refund mechanism and separate architecture approval are required before any funding.

No agreement, refund, escrow funding or other financial operation was initiated for either plan.

## Recovery evidence and expiry boundary

`npm run check` at the release SHA includes `test/job-recovery.test.mjs`, `test/app-workflow.test.mjs` and `test/payment-recovery.test.mjs`. The Windows run and main CI passed. RPC timeout and unfinalised receipts remained retryable with the same synthetic hash. Lease expiry resumed verification, and concurrent polls verified once. An R2 write failure and retry used the same idempotency key. A D1 event-write fault left the state unsettled. A later job-write fault recovered the persisted receipt without a second verification or settlement event. These tests use synthetic receipts and a local database. The pilot provides the live hash continuity evidence above. The poll/lease test covers duplicate polls because the deployed application has no webhook receiver. [Recovery test logs](https://github.com/luch91/arkhai-work-agreements/actions/runs/46011321413/job/140547262422)

The application checks the Sepolia block timestamp and rejects release at or after expiry and reclaim before expiry. Payer reclaim receipt verification requires canonical finality, exact callee/calldata/payer and amount, EAS revocation and a block timestamp at or after expiration. Prolonged RPC or finality delay can exhaust the release window. Operators recover by tracking the original hash and verifying current state before considering an authorised expiry reclaim. The existing collected pilot cannot be reclaimed. No separate live expiry-only proof is planned.

## Zod owner decision

The root operator and root CI install `alkahest-ts@0.7.2 → zod@3.25.76`. The root ABI and wallet compatibility tests also depend on Alkahest. Viem's `abitype@1.2.3` shares the installed optional peer. The isolated Studio-next runtime and frontend dependency trees did not resolve either package. Wrangler confirmed the deployed Worker version and annotated source `e646512e15a5d9c73aba2e81e74d1127c6870e68`. A dry run of that archived source using its two locked installs found neither package among 647 source-map entries and no Zod or Alkahest markers in executable JavaScript. The dry run of the current source agreed. The evidence supports absence from the deployed Worker. The current release changed only Pages. [Advisory](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [Upstream SDK manifest](https://github.com/arkhai-io/alkahest/blob/main/sdks/ts/package.json)

Resource exhaustion requires a caller to reach affected schema validation with an oversized collection that causes many validation failures. The current public Worker does not route request data through Alkahest's helpers. The local operator handles trusted, signed case inputs, and no repository caller uses `decodeZod`. Worker request-size limits and input validation supply additional defence. Residual risk is operator or CI process unavailability if a future script routes untrusted collections into the affected validator.

**Owner decision.** The owner explicitly accepted the documented local operator and CI availability risk temporarily. The advisory remains open. Retain the pinned SDK and trusted local inputs, and review this acceptance if an SDK helper becomes reachable from untrusted input, the runtime bundle changes, or a compatible patch or validated replacement becomes available. Alkahest 1.1.2 still declares Zod 3. Forcing a Zod 4 override crosses the supported range and can break SDK validation. The npm downgrade falls outside tested ABI and custody compatibility. Removing the SDK safely requires a replacement for the legacy operator's ABI, signing, journal and predecessor verification plus parity tests.

## Phase one evidence and owner decisions

### Dispute opening and response

New dispute opens commit a canonical opening record in the existing append-only agreement event. It binds the agreement and version, terms hash, escrow and fulfilment identifiers, fulfilment hash, objection, timestamp and a digest of the complete opening evidence list, including private and superseded record metadata. Evidence bytes stay at their existing sources and private R2 remains private. The list is committed in stored order using the exact JSON serialisation of the persisted evidence array.

The fulfiller response creates a version 2 adjudication snapshot containing the opening hash and the response. The Worker checks the opening commitment and the assessment snapshot before external assessment work. Counsel already binds the assessment snapshot hash. Agreements opened before this change can finish with the existing version 1 format. Historical records and hashes remain compatible. The change requires no D1 migration and awaits release verification in phase three.

### Pilot artefact reconciliation

| §2.3 artefact | What the pilot supports | Remaining gap |
| --- | --- | --- |
| Accepted terms and parties' statements | Persisted agreement revisions, terms and fulfilment hashes, payer objection, and fulfiller response. | The historical pilot keeps its original response-time snapshot. |
| Source and deterministic reproduction | Two commit-pinned files at `5235c378384190aa600f35dfa229345b4b1bee12` and the bound report at `2370d7301cb1455397194230499fdde7f9be68c3`. The report records Node 24, the test command, five test groups and a two-worker run with 16 overlapping requests and one persisted order. | This is a reproducible SQLite environment. A separately deployed order-service staging endpoint and captured request/response samples are absent. |
| Pull request | GitHub's commit-associated PR query returned zero. The accepted fixture was introduced at the root commit, which has no parent to use as a historical PR base. The changed fixture files are `api.mjs`, `orders.mjs`, `retry-worker.mjs` and `test/order-service.test.mjs`. The pilot retains both parties' statements in D1. [Commit and diff](https://github.com/luch91/arkhai-work-agreements/commit/5235c378384190aa600f35dfa229345b4b1bee12) | Original PR link and review discussion remain unavailable. Preserve this as a historical limitation and require explicit PR provenance for later pilot cases. |
| CI run | GitHub's check-runs and workflow-run queries for the accepted commit returned zero. The Check workflow now archives and runs the exact accepted fixture and harness in a separate step, with the pinned commit, Node version and five test results in the log. | The reproduction supplies fresh CI coverage. The original frozen submission still contains its local report and the original GitHub run remains unavailable. |

Phase one reran the exact archived order fixture and test from `5235c378384190aa600f35dfa229345b4b1bee12` with Node 24.11.0 and `node --test test/order-service.test.mjs`. All five tests passed locally and in a separate CI step. The same CI run passed the 43 root tests. Studio-dev CI passed six tests and the compatibility frontend build. [Local output](../artifacts/phase-one-pinned-order/pinned-order-tests.log) · [Check CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46019576765) · [Studio-dev CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46019681262)

The historical proof remains intact. Future cases can attach PR metadata and a CI run at intake. The current live assessment gate accepts commit-pinned raw GitHub files, so archive the relevant PR and CI results in a small commit-pinned report if they need to reach Counsel. Keep source URLs, tested commit, workflow version, timestamp, test names and pass/fail output in the report. [Pilot evidence](../compat/studio-next/evidence/pilot-lifecycle-verification.json) · [Deterministic report](../compat/studio-next/evidence/idempotency-case.json)

### Case C refund requirement

The owner requires the verified rejection itself to enable an authorised refund. The existing pinned escrow exposes collection and expiry reclaim, and the Worker maps rejection to `refund_ready` while still enforcing the escrow timestamp. `reclaimExpired(bytes32)` does not take a verdict or decision identifier. The audited upstream default and unconditional escrow base classes also gate their reclaim methods on expiry. Collection follows the configured arbiter and pays the fulfilment recipient, so eligibility and payer binding for a rejection-triggered route need separate design and verification. Expiry alone cannot satisfy case C. [Default escrow base](https://github.com/arkhai-io/alkahest/blob/fa3d72ef4262df9432be3301887e759c7e1833d5/contracts/src/obligations/escrow/BaseEscrowObligation.sol) · [Unconditional escrow base](https://github.com/arkhai-io/alkahest/blob/fa3d72ef4262df9432be3301887e759c7e1833d5/contracts/src/obligations/escrow/BaseEscrowObligationUnconditional.sol)

Before financing case C, evaluate an existing supported escrow or settlement mechanism that can return funds to the original payer on a bound rejection. Confirm its deployed ABI and semantics before selecting it. Prove in deterministic tests that a final, bound rejection enables the exact payer refund and that approval, indeterminate output, a stale or mismatched decision, an unauthorised signer, and retries cannot authorise or duplicate it. Verify the exact token transfer, final escrow state, and a single audit event. If a compatible existing mechanism cannot be verified, obtain architecture approval before considering contract changes. Case A remains independently executable after explicit financial authorisation.

### Manual assistive technology

Rechecked native desktop access for Windows Narrator 10.0.22621.818 through both desktop entry points. Windows reported an active Narrator process. The desktop pipe failed before window selection, so no speech result was observed. The browser regression now holds the fixture response to assert the loading message and its polite live-region semantics, then releases a controlled 503 and records the resulting status tree. It also checks that Tab reaches the wallet and New controls after the error. This covers the app's accessibility state and keyboard behaviour. The manual Narrator procedure above remains open.

The targeted test passed all nine browser/viewport combinations against the deployed Pages frontend. The full local Windows suite recorded 44 passes, nine hosted-only skips and a WebKit desktop draft test timeout. Its retained trace shows the total timeout was reached during draft saving after slower interactions and axe evaluation. Both isolated repeats passed at the original deadlines. Independent Ubuntu CI passed 45 checkout cases and all 54 hosted cases. [Targeted hosted run](../artifacts/phase-one-hosted-accessibility/results.json) · [Windows matrix](../artifacts/phase-one-browser/results.json) · [Windows isolated repeat](../artifacts/phase-one-webkit-recheck/results.json) · [Checkout and hosted browser CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46019701715)

For a repeatable listening check on an interactive Windows desktop, start Narrator, then run the targeted Playwright test in debug mode:

```powershell
$env:THESMIA_BROWSER_LOCAL = '1'
npm.cmd run test:browser -- --project=chromium-desktop --grep 'keyboard focus, wallet error and protected-route recovery' --debug
```

Step through the test and listen in the Chromium window after Tab reaches “Sign in with wallet,” after Enter produces the missing-wallet error, and while the held agreements request displays “Loading agreements…”. Resume to hear the 503 message, then observe that the next two Tab presses reach the wallet and New controls. Record browser and Narrator versions, actual speech and focus order. This uses a local fixture and requires no wallet.

### Phase one Narrator gate closed

Windows Narrator 10.0.22621.818 and headed Chromium 159.0.8154.6 passed the listening gate using the local source at `c9ff731`. The browser used a foreground fixture window and intercepted every API operation. Audio capture targeted the Narrator process only and transcription ran locally. Early runs captured browser chrome or lost document focus. The passing run established foreground document focus before keyboard navigation and confirmed the following from the speech capture and separate focus observations. [Microsoft process loopback API](https://learn.microsoft.com/en-us/windows/win32/api/mmdeviceapi/nf-mmdeviceapi-activateaudiointerfaceasync)

| Check | Observed Narrator speech and result |
| --- | --- |
| Tab to wallet control | “Sign in with wallet, button.” Focus reached the wallet button. |
| Activate without a wallet | “Open the workspace in a browser with an Ethereum wallet.” Focus stayed on the wallet button. |
| Sign in with a fixture and hold the list response | “Loading agreements.” The status remained present while the response was held. |
| Resolve the list request with a fixture 503 | “Verification service unavailable.” The error was exposed in the same live region. |
| Resume keyboard navigation | Narrator announced “New,” and the first Tab after the error focused New because focus was already on the wallet control. The next Tab moved to browser chrome. |

The frontend now retains focus on the wallet button while the request is pending and updates the message inside a stable, atomic live region. Duplicate actions remain guarded by the existing busy state. Check and browser CI passed for the candidate. The local browser run retained a Firefox tablet timeout, and the isolated repeat passed at the original deadline. This gate verifies the release candidate. Deployment and release verification remain in phase three. [Focus observations](../artifacts/phase-one-narrator/native7/observations.json) · [Check CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46049788867) · [Browser CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46049788822)

Phase one is complete. The original PR and CI artefacts remain documented historical limitations alongside the independently reproduced pinned fixture. The refund and Zod decisions are recorded above. Phase two can now begin with non-financial preflight. Funding case A requires explicit authority for the specific wallets, amount and fee limits. Case C additionally requires a verified rejection-enabled refund design.

## Phase two execution

The phase-two scenarios were cross-checked against §§1.1, 13.2 and 19 of `Thesmia_Agent_Work_Agreements_Fair_Payment_Settlement_Handover_v3.docx`, SHA-256 `37f52e90122ee45f03c2fbd8a713835d118505cba5a69481a240efc98c4fb3de`.

The owner authorised Phase 2. Execution uses the existing dedicated test wallets, 1 USDC per case on Sepolia, the existing 100,000,000,000,000 wei ceiling per Sepolia transaction and the 1,000,000,000,000,000 base-unit ceiling per Studio-dev assessment step. A has five Sepolia steps and C has six Sepolia steps and four Studio-dev steps, so the combined planned ceilings are 0.0011 test ETH and 0.004 Studio-dev GEN. The balance preflight on Node 24.11.0 found 19 test USDC in the payer wallet and verified the existing Studio-dev submitter against the supervisor. `node scripts/check-settlement-readiness.mjs <public-wallets.json>` repeats the checks.

| Case | Phase two status | Verification and remaining gate |
| --- | --- | --- |
| A. Successful fulfilment | **PARTIAL, live execution under way** | Created and jointly signed hosted agreement `f64e2ef9-29d6-46f8-ba52-44fb8be83c06`, terms SHA-256 `0x18b6b9d26796c065ac1316a3ab3c4d172aa9cdfefbca0198479aeb7a0b2122af`. The exact 1 USDC allowance was finalized and recorded once at revision 5. The funding transaction succeeded at block `12225192` and was awaiting finality at the checkpoint. The runner continues from the reserved funding hash before submitting fulfilment, evidence, signed acceptance, oracle authorisation and collection through Pages. [Allowance receipt](https://sepolia.etherscan.io/tx/0xd5acf42e46c842446fc3cbe3889328f785001475feba313ebfa6a0e00d365b4e) · [Funding receipt](https://sepolia.etherscan.io/tx/0xe128a7e17a0bb887d862307b96e0528b4a8bd64436f9443e936e37559c9ff20d) |
| B. Disputed fulfilment, approve | **COMPLETE** | The historical funded settlement and revision 25 remain the evidence for this case. |
| C. Disputed fulfilment, reject | **PARTIAL, signed case and fork proof** | The new signed settlement mode uses the existing ERC-20 escrow, EAS string obligations, oracle and composable arbiters. A finalized bound Counsel rejection allows the payer to write a claim, the oracle to authorise the claim in a separate decision branch, and the payer to collect against it before expiry. The application verifies the authority and decision binding before quoting each step. Both agents signed Case C `04e3ebcc-798e-4ddc-aa34-d6d3c626e795` in the isolated local Worker. Live proof requires funding, a fresh final Counsel rejection and a canonical Sepolia refund receipt. [Immutable deficient-case report](../compat/studio-next/evidence/phase-two-deficient-order-report.json) · [Escrow fork report](../compat/studio-next/evidence/phase-two-rejection-fork.json) |
| D. Undetermined result | **COMPLETE** | Historical revision 19 remains the protected manual-review evidence. |

### Case C contract and application checks

The Anvil verification ran on local chain 31337 from canonical Sepolia block 12224993. The source recovered from the pinned Alkahest SDK commit and the fork's bytecode checks support the existing contract selection. The fork proved an exact 1 USDC payer transfer, the original UID revoked before expiry, a single collection event and no second collection. It also proved the release branch pays the fulfiller and blocked a missing approval, early expiry reclaim, wrong oracle, wrong decision branch, wrong recipient and wrong escrow UID. The local hashes in the fork report are simulation evidence. The configured oracle remains a trust boundary. Sepolia checks its authorisation, while the application independently checks the Studio-dev finality and canonical decision before it supplies calldata. [Pinned escrow base](https://github.com/arkhai-io/alkahest/blob/bf5012895c3fda628d09404e13b5b51e618ba8b7/contracts/src/BaseEscrowObligation.sol) · [Pinned oracle arbiter](https://github.com/arkhai-io/alkahest/blob/bf5012895c3fda628d09404e13b5b51e618ba8b7/contracts/src/arbiters/TrustedOracleArbiter.sol)

Reproduce the fork with `anvil --host 127.0.0.1 --port 18545 --chain-id 31337 --fork-url https://ethereum-sepolia-rpc.publicnode.com --fork-block-number 12224993 --silent` and `node scripts/verify-rejection-escrow-fork.mjs 12224993`. The local Worker uses `scripts/phase-two-case-c-worker.ps1` and a separate persistence directory. Starting it with the Case C agreement ID enables the existing Studio-dev signer for that ID alone. The deployed funded-assessment restriction remains on the historical pilot. Case A and C use separate durable journals. Because they share an exact-amount token allowance, Case C approval must wait for confirmed Case A funding.

`npm run check` passed 46 root tests on Windows and in Check CI at `a06cb1c`. `npm --prefix compat/studio-next test` passed six compatibility tests on Windows, and the compatibility workflow passed at `8c1011c`. `node --test test/job-recovery.test.mjs test/payment-recovery.test.mjs` passed nine tests. They cover both refund paths, wrong decision or binding, wrong role, receipt/claim substitution, exact amount, finality and recovery. The new D1 fixture persists the refund event, simulates a failed job-completion write, and proves two concurrent retries recover the same receipt and event without another verification. The existing expiry path remains time-gated. [Check CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46056250670) · [Studio-dev CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46056077937)

Browser CI at `8c1011c` passed 54 checkout cases with nine hosted-only skips. A concurrent Windows run recorded 27 passes, nine hosted-only skips and 18 timeouts in existing Firefox and WebKit cases. The targeted refund controls suite recorded eight passes and a WebKit desktop timeout, which also reproduced in isolation. The isolated trace showed that the workflow asserted the authorise and refund controls successfully and reached the last manual-review navigation at the 45-second deadline. The fixture now reopens the record in the same page and reloads once for the oracle sign-in. The isolated WebKit rerun passed in 25.4 seconds. Earlier traces remain preserved. The public Pages smoke test passed and phase three still owns publication and hosted accessibility verification. [Browser CI](https://github.com/luch91/arkhai-work-agreements/actions/runs/46055205794)
