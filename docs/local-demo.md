# Local Demo Walkthrough

This is the “prove it works” flow on your machine.

## 1) Start dependencies

Make sure Docker (or OrbStack) is running, then:

```bash
pnpm install
pnpm dev:docker
```

This starts:

- Postgres on `localhost:5432`
- RustFS (S3-compatible) on `localhost:9000` and console on `localhost:9001`

## 2) Start the API

```bash
pnpm dev:api
```

The API will:

- create its database tables (dev)
- ensure the S3 bucket exists (dev)
- expose Swagger and endpoints

## 3) Start the Dashboard

```bash
pnpm dev:web
```

Open the URL printed by Vite.

## 4) Create a Project + API key

In the dashboard:

1. Click **Create project**.
2. Click **Create key**.
3. Copy the returned API key.

## 5) Start the Demo Website

```bash
pnpm dev:local-site
```

Open the URL printed by Vite.

Paste the API key, click **Start recording**, then click/scroll/type for a few seconds.

## 6) Replay

Back in the dashboard:

- Click a session in the sessions list.
- Press **Play**.

If you don’t see sessions:

- confirm API base URL matches your API
- confirm you pasted the right key in the demo site
- confirm Docker is running (Postgres + RustFS)

