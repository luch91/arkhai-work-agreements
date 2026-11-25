# Product network decision

Use Studio-dev, chain 61997, for the initial testnet application pilot. Pin its canonical RPC and existing v0.4 deployments. Keep it separate from the stable Studionet integration and treat its state as disposable. Promotion to a persistent stable testnet requires a separately verified supervisor, explicit configuration and a fresh deployment manifest.

The stable Studionet RPC returned chain 61999 and schemas for both Penumbra contracts. The historical CounselSupervisor at `0x44Bc848535305569F64b19DbF9405c8f8A3C3D89` exposes `evaluate` and `get_decision`. It lacks the preview interface's explicit authorised signer getter. Bradbury's recorded deployment checks returned runner or uninitialised transaction errors. Reuse the preview deployments for the pilot and preserve all prior deployments. See the [baseline audit](phase-0-audit.md).

| Studio-dev v0.4 pilot contract | Address | Interface |
| --- | --- | --- |
| CounselSupervisor, structured recovery | `0x128fE3C122B87aFa280C7E29618401AE17760a23` | `evaluate`, `get_decision`, `get_authorized_submitter`, policy `counsel-structured-2` |

The structured recovery supervisor finalized in transaction `0x6f504602ae643087f81aeaf870e46aaf9e67be83ab09fbba32935d23946fe49f`, source hash `0x8a84b913882acb8e5c5fdf693d8c792de6b0dc5da5081ccd797efe14b8edfcd8`, with signer `0x762FF3b1946cc7e2bedC746c649A7CDF2D47A9f2` and a quoted fee of 393657500012941 base units. Supervisor `0x80dEDa3378c4a7C526D24642b005D92B868418c8` remains pinned to the revision-19 historical decision; it is not rewritten or reused for recovery. [Structured deployment](https://explorer-studio-dev.genlayer.com/tx/0x6f504602ae643087f81aeaf870e46aaf9e67be83ab09fbba32935d23946fe49f)
| DissensusOracle | `0x128394B37cA6E33f0b7711Ec6e87958568A36556` | `resolve`, `get`, `is_contested` |
| EscalatingVerdict | `0xa3dED11F25D11c71353b977Da36ebF8B040D2C65` | `open_dispute`, `resolve`, `get` |

See the [finalised deployment and execution receipts](studio-next-compatibility.md#observed-results). The documented GenVM inter-contract interfaces support synchronous reads and asynchronous emitted writes. The three existing deployments expose top-level methods with no orchestration entry point. Coordinate separate transactions through the backend so each advisory result can be checked against its own final receipt, transaction arguments and case binding before submitting the next step. This requires no cross-network relay between the three preview contracts. [GenLayer inter-contract calls](https://docs.genlayer.com/developers/intelligent-contracts/features/interacting-with-intelligent-contracts)

Alkahest settlement stays on Ethereum Sepolia (11155111). The pinned SDK registry resolves ERC-20 escrow `0xB2c808911E84E80156101983897Da7c80e13cB47`, trusted oracle `0x3B2a812E3eb3B729D40d866Da16c2BB2b6cDd2f2`, string obligation `0xC51C938f5497be8157DAf8CCc3Eb11Afb8b752C0` and EAS `0xC2679fBD37d54388Ce493F1DB75320D236e1815e`. Use six-decimal test USDC at `0x1c7D4B196Cb0C7B01d743Fbc6116a902379C7238`, one test USDC per pilot agreement, three distinct wallets and an explicit expiry. The Sepolia oracle authorises only the action justified by the verified decision or the payer's signed acceptance. It is a trusted signer across the two networks. [Historical payment proof](phase-0-audit.md#payment-route-and-signers)
