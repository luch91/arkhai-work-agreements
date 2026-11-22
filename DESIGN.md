# Arkhai Work Agreements design

The workspace is a shared agreement record for a payer, fulfiller and authorised oracle. The timeline is its organising element. It gives each milestone an actor and a state, with the related proof attached to the same agreement.

Use navy `#142139` for the masthead and major text, cool paper `#f0f3f8` for the workspace, white `#ffffff` for records, indigo `#3f4fc1` for actions and amber `#f4c16e` for the masthead's testnet marker. `app/public/style.css` owns the runtime tokens. Georgia is used for editorial headings, system sans for controls and system monospace for hashes and wallet identifiers.

Keep the source agreement and action controls together. A narrow column holds agreement navigation on desktop and collapses above the record at mobile widths. Keep chain status text explicit. Reserve finalised and verified language for outcomes the Worker has checked.
