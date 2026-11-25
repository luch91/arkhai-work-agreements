# Agreement workspace behaviour

The wallet signs a one-time challenge to enter the workspace. Each agreement has one authoritative record and a timeline of persisted actions. The application reloads the record after mutations and leaves forms open on errors. Cloudflare Pages serves the public Thesmia frontend at `https://thesmia.pages.dev`; its `/api/*` Function proxies to the unchanged Worker, which remains the identity, API and scheduled-verification service.

Role and state determine which controls appear. The Worker independently enforces both. Proposal and acceptance display the version and terms hash. Funding, arbitration, collection and expiry recovery open wallet confirmation using a quote supplied by the Worker. Chain status remains pending until the finality verifier accepts the exact transaction and its resulting events.

Native inputs, button focus and the shared live region handle field interaction and feedback. Each agreement view is usable on a narrow screen. Private files download as attachments after participant authorisation and integrity checks.
