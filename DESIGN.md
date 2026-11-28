# Thesmia design

The workspace is a shared agreement record for a payer, fulfiller and authorised oracle. Its settlement-console direction puts the accepted criteria or Counsel decision beside the payment record and role-specific actions. A verification ledger distinguishes accepted terms, frozen evidence, recorded decisions and verified settlement receipts. The complete agreement and append-only timeline remain below.

Use graphite `#151a1d` for the workspace, charcoal `#1c2327` for records, silver `#e7eded` for primary text, restrained teal `#a5d7cc` for actions and completed checks, and amber `#f4c16e` for pending states and the testnet marker. Use flat surfaces, quiet rules and small corner radii. `app/public/style.css` owns the runtime tokens. Georgia is reserved for the wordmark and sign-in headline; system sans is used for application text and system monospace for identifiers.

Keep the source agreement and action controls together. A narrow column holds agreement navigation on desktop and collapses above the record at mobile widths. Keep chain status text explicit. Reserve finalised and verified language for outcomes the Worker has checked.

Expose Dashboard, Agreements, Evidence, Settlements and Activity in persistent workspace navigation before wallet connection. Connection unlocks records and role-specific actions; creating a new agreement is a separate workflow. Open the first existing agreement after authentication. The primary decision and authorisation panels share a row, with a verification ledger below and two-column supporting records. Reflow to one column on narrow screens.

Use a Connect wallet picker with discovered installed providers, a connected-account view and a disconnect control. Request Ethereum Sepolia before the authentication challenge is signed. Add the chain only when the selected wallet reports it unknown, then verify the active chain. A rejected or ineffective network change must stop authentication. Account changes clear the local authenticated session; sensitive actions check the network again.
