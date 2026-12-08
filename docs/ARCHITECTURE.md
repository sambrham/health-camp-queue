# System Architecture — Digital Queue Management System for Health Camps

## 1. Architecture Diagram

```mermaid
flowchart TB
  subgraph Clients["Camp Devices (Browsers on LAN / Localhost)"]
    Home["index.html\n(Landing Portal)"]
    Token["token.html + token.js\n(Patient Phone / Reception)"]
    Staff["staff.html + staff.js\n(Staff Laptop Console)"]
    Display["display.html + display.js\n(Waiting-Area TV Board)"]
    QueueClient["queue.js (window.HCQueue)\nREST + SSE + 3s Poll + Offline Fallback"]
  end

  subgraph Server["Node.js + Express Server (server/server.js, 0.0.0.0:3000)"]
    Boot["GET /api/boot.js\n(Sync Server Detection)"]
    RateLimit["Rate Limiter\n(POST /api/tokens)"]
    PinAuth["STAFF_PIN Auth\n(X-Staff-Pin + timingSafeEqual)"]
    REST["REST Endpoints\n(/api/tokens, /queue, /board,\n/counters, /staff, /admin)"]
    SSE["SSE Broadcaster\n(GET /api/events)"]
    Static["Static Asset Server\n(Blocks /server, /docs, /tests, dotfiles)"]
  end

  subgraph DataLayer["SQLite Persistence (server/db.js via node:sqlite)"]
    Tx["DatabaseSync + WAL Mode\nBEGIN IMMEDIATE Transactions"]
    DB[("server/data/queue.db\ncounters & tokens tables")]
  end

  subgraph Offline["Offline Demo Fallback"]
    LS["localStorage ('hcq.v1') + storage Event"]
  end

  Home --> Token
  Home --> Staff
  Home --> Display
  Token --> QueueClient
  Staff --> QueueClient
  Display --> QueueClient

  QueueClient -.->|"GET /api/boot.js"| Boot
  QueueClient -->|"POST /api/tokens"| RateLimit --> REST
  QueueClient -->|"Staff actions (X-Staff-Pin)"| PinAuth --> REST
  QueueClient <-->|"EventSource (3s poll fallback)"| SSE
  REST -->|"Broadcasts action/dept/code"| SSE
  REST --> Tx <--> DB
  Static --> Clients
  QueueClient -.->|"When server unreachable"| LS
```

## 2. Data Flow Diagram

```mermaid
sequenceDiagram
  actor Patient
  actor Staff
  participant TokenUI as token.html (Phone)
  participant StaffUI as staff.html (Laptop)
  participant DisplayUI as display.html (TV)
  participant Server as Express (server.js)
  participant SQLite as SQLite (db.js)

  Note over TokenUI,DisplayUI: Each device loads /api/boot.js and opens EventSource(/api/events)

  Patient->>TokenUI: Submit check-in form
  TokenUI->>Server: POST /api/tokens (rate-limited, validated)
  Server->>SQLite: BEGIN IMMEDIATE -> increment counters -> INSERT tokens -> COMMIT
  SQLite-->>Server: Return G-001, position, estimatedWait
  Server-->>TokenUI: 201 Created + ticket data
  Server-->>StaffUI: SSE event: queue {action:"issue", dept:"G", code:"G-001"}
  Server-->>DisplayUI: SSE event: queue {action:"issue", dept:"G", code:"G-001"}

  Staff->>StaffUI: Enter STAFF_PIN (stored in sessionStorage)
  StaffUI->>Server: POST /api/staff/verify (X-Staff-Pin)
  Server-->>StaffUI: 200 {ok:true}

  Staff->>StaffUI: Click "Call next"
  StaffUI->>Server: POST /api/counters/G/next (X-Staff-Pin)
  Server->>SQLite: BEGIN IMMEDIATE -> select top waiting -> status='serving', called_at=now
  Server-->>StaffUI: 200 {token}
  Server-->>DisplayUI: SSE -> GET /api/board (no names/phones) -> display G-001 + pulse
  Server-->>TokenUI: SSE -> GET /api/tokens/G-001 -> ticket updates to "Your turn"

  Staff->>StaffUI: Click "Mark done" (or confirm "No show")
  StaffUI->>Server: POST /api/counters/G/done (or /skip)
  Server->>SQLite: UPDATE status='done'/'no-show', completed_at=now
  Server-->>DisplayUI: SSE -> card returns to "Counter is free"
  Server-->>TokenUI: SSE -> ticket updates to "Done" / "Missed"
```

## 3. SQLite Database Schema (`server/db.js`)

Stored in `server/data/queue.db` (configurable via `DB_PATH`) using Node's built-in `node:sqlite` (`DatabaseSync`) with `PRAGMA journal_mode = WAL` and `PRAGMA busy_timeout = 5000`:

```sql
CREATE TABLE IF NOT EXISTS counters (
  dept TEXT PRIMARY KEY,
  next_seq INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS tokens (
  code TEXT PRIMARY KEY,
  seq INTEGER NOT NULL,
  dept TEXT NOT NULL CHECK(dept IN ('G', 'E', 'D', 'P')),
  name TEXT NOT NULL,
  phone TEXT NOT NULL DEFAULT '',
  type TEXT NOT NULL CHECK(type IN ('walk-in', 'appointment')),
  slot TEXT,
  ready_at INTEGER NOT NULL,
  priority INTEGER NOT NULL DEFAULT 0,
  status TEXT NOT NULL CHECK(status IN ('waiting', 'serving', 'done', 'no-show')),
  created_at INTEGER NOT NULL,
  called_at INTEGER,
  completed_at INTEGER
);

CREATE INDEX IF NOT EXISTS idx_tokens_dept_status_order
  ON tokens(dept, status, priority DESC, ready_at ASC, created_at ASC, seq ASC);
```

### Token Field Reference
| Column / JSON Field | Type | Description |
| :--- | :--- | :--- |
| `code` | `TEXT` / `string` | Formatted token ID (`<DEPT>-<3-digit seq>`, e.g. `"G-004"`). |
| `seq` | `INTEGER` / `number` | Monotonic per-department sequence number starting at `1`. |
| `dept` | `TEXT` / `string` | Service code: `"G"`, `"E"`, `"D"`, or `"P"`. |
| `name` | `TEXT` / `string` | Trimmed patient name (`2–80` chars on server). Never shown on `display.html` or `/api/board`. |
| `phone` | `TEXT` / `string` | Optional phone (`7–15` digits if provided). Never shown on `/api/board` or in CSV export. |
| `type` | `TEXT` / `string` | `"walk-in"` or `"appointment"`. |
| `slot` | `TEXT` / `string \| null` | Appointment slot string when `type === "appointment"`, else `null`. |
| `ready_at` (`readyAt`) | `INTEGER` / `number` | Epoch ms used for queue ordering (`createdAt` for walk-ins; parsed `slot` timestamp for appointments). |
| `priority` | `INTEGER` / `boolean` | `1` (`true`) for senior citizen, pregnant, or urgent-care patients; else `0` (`false`). |
| `status` | `TEXT` / `string` | `"waiting"`, `"serving"`, `"done"`, or `"no-show"`. |
| `created_at` (`createdAt`) | `INTEGER` / `number` | Epoch ms when token was issued. |
| `called_at` (`calledAt`) | `INTEGER` / `number \| null` | Epoch ms when moved to `"serving"`, initially `null`. |
| `completed_at` (`completedAt`) | `INTEGER` / `number \| null` | Epoch ms when moved to `"done"` or `"no-show"`, initially `null`. |

## 4. Token Numbering, Queue Ordering, and Wait-Time Formula

### Services & Average Durations
- `G` — General medicine (`8` min)
- `E` — Eye check (`6` min)
- `D` — Dental (`10` min)
- `P` — Child health (`7` min)

### Token Numbering & Atomicity
- Inside a SQLite `BEGIN IMMEDIATE` transaction, `issueToken` reads and increments `counters.next_seq` for `dept`, formats `code = dept + "-" + String(nextSeq).padStart(3, "0")`, and inserts the row into `tokens`. Two concurrent requests cannot receive the same token number.
- `callNext(dept)` also runs inside `BEGIN IMMEDIATE`, checking that no token is currently `"serving"` for `dept` before promoting the single top waiting candidate (`LIMIT 1`).

### Queue Ordering & Wait Formula
- **Order**: `ORDER BY priority DESC, ready_at ASC, created_at ASC, seq ASC`.
- **Estimated Wait** (`estimateWait`): `0` if `status !== "waiting"`, otherwise `(positionIndex + activeOffset) * SERVICES[dept].avgMinutes`, where `positionIndex` is the 0-based index (`position - 1` in `/api/tokens/:code`) and `activeOffset` is `1` if someone is currently `"serving"` in `dept` (else `0`).
- **Camp Summary Average Wait**: For each service and total, computes the mean of `Math.max(0, called_at - ready_at) / 60000` across tokens with `called_at IS NOT NULL`, rounded to 1 decimal place (or `null` when none have been called).

## 5. Server REST & SSE API (`server/server.js`)

| Method & Path | Auth | Purpose |
| :--- | :--- | :--- |
| `GET /api/boot.js` | Public | Returns `window.__HCQ_SERVER__ = true;` (`no-store`) for synchronous client mode detection. |
| `GET /api/events` | Public | Server-Sent Events stream emitting `connected` and privacy-safe `queue` events (`{ action, dept, code, ts }`), plus 25s heartbeats. |
| `POST /api/tokens` | Public (Rate-limited) | Validates input and issues a new token inside a SQLite transaction (`201` `{ token, position, estimatedWait }`). |
| `GET /api/tokens/:code` | Public | Normalizes token code (accepting `G-004`, `g4`, `G 4`) and returns `{ token, position, waitingCount, estimatedWait }` (`404` if missing). |
| `GET /api/queue/:dept` | Public | Returns `{ dept, service, serving, waiting, stats }` for a department (`G`, `E`, `D`, `P`). |
| `GET /api/board` | Public | Privacy-safe display payload containing only `dept`, `name`, `avgMinutes`, `servingCode`, `nextUpCodes` (up to 3), and `waitingCount`. |
| `POST /api/staff/verify` | `X-Staff-Pin` | Verifies the session PIN against `STAFF_PIN` (`401` if invalid, `503` if `STAFF_PIN` unset). |
| `POST /api/counters/:dept/next` | `X-Staff-Pin` | Atomically calls the next waiting patient for `dept` (`200` `{ token, alreadyServing }`). |
| `POST /api/counters/:dept/again` | `X-Staff-Pin` | Broadcasts a `callAgain` SSE event for the currently serving token (`404` if idle). |
| `POST /api/counters/:dept/done` | `X-Staff-Pin` | Marks the currently serving token as `"done"`. |
| `POST /api/counters/:dept/skip` | `X-Staff-Pin` | Marks the currently serving token as `"no-show"`. |
| `POST /api/admin/clear` | `X-Staff-Pin` | Deletes all rows in `tokens` and resets all `counters.next_seq` to `0`. |
| `GET /api/staff/summary` | `X-Staff-Pin` | Returns per-service and total counts (`issued`, `seen`, `missed`, `waiting`, `serving`, `avgWaitMinutes`). |
| `GET /api/staff/export.csv` | `X-Staff-Pin` | Downloads `camp-queue-summary.csv` (`token,service,visit_type,priority,issued_time,called_time,status`) with no phone numbers. |

## 6. Client `HCQueue` API & Sync (`queue.js`)

`window.HCQueue` preserves the same public methods across both server mode and offline `localStorage` fallback mode:
- **Mode detection**: Reads `window.__HCQ_SERVER__` (set by `/api/boot.js` when served by Node). When false or on network failure, switches to `"Offline demo mode"` using `localStorage["hcq.v1"]` and `storage` events.
- **Real-time sync**: When online, opens `EventSource("api/events")` (`"Live synced"`). On `onerror` or missing `EventSource`, falls back to 3-second polling (`"Live (3s poll)"`), triggering `subscribe` listeners automatically.
- **Public exports**: `STORAGE_KEY`, `SERVICES`, `issueToken`, `getToken`, `getTokenDetails`, `waitingList`, `servingNow`, `callNext`, `callAgain`, `markDone`, `markNoShow`, `clearAll`, `estimateWait`, `getBoard`, `getQueue`, `getSummary`, `exportCsv`, `verifyPin`, `getStaffPin`, `setStaffPin`, `isServerMode`, `getConnectionStatus`, `onConnectionChange`, `subscribe`.
