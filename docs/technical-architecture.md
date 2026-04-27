# Technical Architecture (Deep Dive)

## Components

### `packages/recorder` (first-party recorder)

Responsible for:

- Building a **full DOM snapshot** (serialized node tree with stable node IDs)
- Capturing incremental changes:
  - DOM mutations via `MutationObserver`
  - user inputs (`input`/`change`)
  - clicks
  - scroll events
  - viewport resize
  - SPA navigation (`history.pushState`, `replaceState`, `popstate`)
- Applying privacy rules:
  - `data-egglytics-mask` masks text/value
  - `data-egglytics-block` replaces subtree with a placeholder
- Batching and uploading events to the API

### `apps/api` (.NET API)

Responsible for:

- Accepting ingest traffic from tracked sites
- Writing searchable metadata to Postgres
- Writing large payloads to S3-compatible object storage
- Serving playback to the dashboard (list sessions + return merged events)

### `apps/web` (dashboard + player)

Responsible for:

- Creating projects + API keys (MVP has no auth)
- Listing sessions
- Loading events and replaying them in an iframe using a custom player

### `examples/local-site` (demo site)

A small website that installs the recorder and generates events.

## Data model (Postgres)

Tables (EF Core):

- `projects`: project container
- `project_api_keys`: keyed by SHA-256 hash, stores project membership and revocation state
- `sessions`: metadata for each recording session
- `session_chunks`: per-upload chunk pointers to S3 objects

## Storage model (S3)

Each uploaded chunk is stored as a gzipped JSON blob:

- Key: `sessions/{sessionId}/{chunkId}.json.gz`
- Content: `{ "v": 1, "events": [ ... ] }`

The DB stores:

- `session_chunks.object_key`
- `session_chunks.seq` (ordering)

## Event format (recorder → API → player)

Top-level wrapper:

- `{ v: 1, events: EggEvent[] }`

Core event types:

- `full`: a full snapshot of the document (serialized nodes list + rootId)
- `mut`: incremental DOM mutations (adds/removes/attrs/texts)
- `input`: input/select/textarea value changes (masked when configured)
- `click`: click position + target nodeId
- `scroll`: window scroll (id=0) or element scroll
- `viewport`: resize
- `location`: SPA URL changes

The player:

1. Finds the first `full` snapshot and reconstructs the DOM in a sandboxed iframe.
2. Applies subsequent events in timestamp order up to the playback cursor.

## API endpoints

Admin-ish (no auth in MVP):

- `POST /api/projects` → `{ projectId }`
- `POST /api/projects/{projectId}/keys` → `{ apiKey, apiKeyId }`

Ingest:

- `POST /api/ingest/sessions/start` (header `x-egglytics-key`) → `{ sessionId }`
- `POST /api/ingest/sessions/{sessionId}/events` (header `x-egglytics-key`) → stores chunk, returns `{ chunkId, seq }`

Playback:

- `GET /api/projects/{projectId}/sessions`
- `GET /api/sessions/{sessionId}`
- `GET /api/sessions/{sessionId}/events` → merges chunk payloads from S3 and returns `{ v, events }`

## Local development notes

- The API currently calls `EnsureCreated()` and `EnsureBucketAsync()` at startup, so it requires Postgres + S3 to be reachable.
- For production, you’d typically replace `EnsureCreated()` with migrations and make bucket provisioning an explicit deploy step.