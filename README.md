# Egglytics (Local MVP)

Egglytics is a local session replay MVP:

- A **website** installs `@egglytics/recorder` (our first‑party recorder).
- The recorder sends replay events to the **.NET API** (Postgres metadata + S3-compatible blob storage).
- The **dashboard** lists sessions and replays them in a sandboxed iframe.

## Quick start (local)

Prereqs:

- Node + pnpm
- .NET 8
- Docker (or OrbStack) running

Start infra and apps:

```bash
pnpm install
pnpm dev:docker
pnpm dev:api
pnpm dev:web
pnpm dev:local-site
```

Then:

1. Open the dashboard (Vite output URL).
2. Create a project and create an API key.
3. Open the local demo site (Vite output URL), paste the API key, click **Start recording**, then interact with the page.
4. Back in dashboard, select the session and press **Play**.

## Guides

- Non-technical guide: `docs/user-guide.md`
- Technical deep dive: `docs/technical-architecture.md`
- Local demo walkthrough: `docs/local-demo.md`

