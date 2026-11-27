# Thesmia outstanding requirements verification

Reviewed on 27 November 2026 against `Agent_Work_Agreements_Fair_Payment_Settlement_Handover_v2.docx`. The original in Downloads has SHA-256 `84d5fdaec11fbbbca93e8b9a718b8855f198c04cc26f61538dae7df8705e30a4`, matching the matrix baseline. The checkout started at `c6c1281` with unpublished browser tests, recovery tests and an SDK removal proposal. Remediation and verification code is in local commit `19889a9`. See the [traceability matrix](requirements-traceability.md) for the all-requirements record.

| Outstanding requirement | Work and evidence | Remaining verification or decision |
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

Existing Pages, Worker, D1, R2, contracts, agreements, escrow, signatures and history were preserved. This closure work used fixture data and read-only network commands. Git confirms the two historical evidence JSON files are unchanged from `c6c1281`. Published CI and deployment verification of the remediation remain open.
