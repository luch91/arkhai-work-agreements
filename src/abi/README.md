# Pinned Alkahest interfaces

These ABI-only JSON artefacts were extracted from the previously locked `alkahest-ts@0.7.2` npm package. Each file records its original package path and SHA-256 of the complete source artefact. Bytecode is deliberately omitted. These are interface data, not a copy of the SDK implementation or its dependency tree.

The deployed Sepolia addresses are retained in `app/payment.mjs` and independently documented in `docs/product-network.md`. The operator adapter checks attestation UID, issuer and schema. Tests compare every operator write against these pinned ABIs, compare funding calldata with the hosted payment adapter, reject substituted attestation events, and preserve the existing fee ceiling and single-write journal checks.

Do not regenerate these files from an unpinned package or silently change the contracts. A registry or ABI upgrade requires the payment and receipt compatibility checks again.
