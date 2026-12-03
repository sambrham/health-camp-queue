# System Architecture — Digital Queue Management System for Health Camps

## 1. Architecture Diagram

```mermaid
flowchart TB
  subgraph Pages["Presentation Layer (HTML + style.css)"]
    Home["index.html\n(Landing Portal)"]
    Token["token.html\n(Patient Check-In & Lookup)"]
    Staff["staff.html\n(Staff Counter Console)"]
    Display["display.html\n(Waiting-Area Display Board)"]
  end

  subgraph Controllers["Client Logic Layer (Plain JS)"]
    AppJS["app.js\n(Large Text Toggle, Card Keys, Summary)"]
    TokenJS["token.js\n(Form Validation, Lookup, Print)"]
    StaffJS["staff.js\n(Counter Actions, Speech, Dialogs)"]
    DisplayJS["display.js\n(Board Grid, Pulse, Clock, Fullscreen)"]
  end

  subgraph DataLayer["Shared Data Module"]
    QueueJS["queue.js (window.HCQueue)\nQueue Ordering, Wait Estimates, Pub/Sub"]
  end

  subgraph BrowserAPIs["Browser Platform APIs"]
    LS["localStorage ('hcq.v1')\n+ 'hcq.staff.dept' + 'hqms-large-text'"]
    StorageEvt["window 'storage' Event\n(Cross-Tab Same-Origin Sync)"]
    Speech["window.speechSynthesis"]
    Print["window.print() + @media print"]
    Fullscreen["Fullscreen API"]
  end

  Home --> AppJS
  Token --> AppJS
  Token --> TokenJS
  Staff --> AppJS
  Staff --> StaffJS
  Display --> AppJS
  Display --> DisplayJS

  TokenJS --> QueueJS
  StaffJS --> QueueJS
  DisplayJS --> QueueJS
  AppJS -.->|"Reads if present"| QueueJS

  QueueJS <-->|"JSON Read/Write"| LS
  StorageEvt -->|"Key 'hcq.v1' or null"| QueueJS
  StaffJS --> Speech
  TokenJS --> Print
  DisplayJS --> Fullscreen
```

## 2. Data Flow Diagram

```mermaid
sequenceDiagram
  actor Patient
  actor Staff
  participant TokenUI as token.html (token.js)
  participant Queue as queue.js (HCQueue)
  participant LS as localStorage["hcq.v1"]
  participant StaffUI as staff.html (staff.js)
  participant DisplayUI as display.html (display.js)

  Patient->>TokenUI: Submit form (name, dept, type, slot, priority)
  TokenUI->>Queue: issueToken({...})
  Queue->>LS: Save updated counters & tokens
  Queue-->>TokenUI: Return token (e.g., G-003) & notify same-tab listeners
  LS-->>StaffUI: Browser fires 'storage' event
  StaffUI->>Queue: waitingList(dept), servingNow(dept)
  LS-->>DisplayUI: Browser fires 'storage' event
  DisplayUI->>Queue: waitingList(dept), servingNow(dept)

  Staff->>StaffUI: Click "Call next"
  StaffUI->>Queue: callNext(dept)
  Queue->>LS: Update top waiting token to status="serving", calledAt=now
  LS-->>DisplayUI: 'storage' event -> show G-003, pulse card, aria-live announce
  LS-->>TokenUI: 'storage' event -> live ticket card updates to "Your turn"

  Staff->>StaffUI: Click "Mark done" (or confirm "No show")
  StaffUI->>Queue: markDone(dept) / markNoShow(dept)
  Queue->>LS: Update serving token to "done" / "no-show", completedAt=now
  LS-->>DisplayUI: 'storage' event -> card returns to "Counter is free"
  LS-->>TokenUI: 'storage' event -> ticket card updates to "Done" / "Missed"
```

## 3. Token Data Model (`queue.js`)

All queue state is serialized as JSON in `localStorage` under the key `"hcq.v1"`:

```json
{
  "version": 1,
  "counters": { "G": 0, "E": 0, "D": 0, "P": 0 },
  "tokens": []
}
```

Each object in `tokens` contains these exact fields defined in [queue.js](file:///c:/Users/SAMBRHAM/Desktop/community%20project/queue.js#L197-L211):

| Field | Type | Description |
| :--- | :--- | :--- |
| `code` | `string` | Formatted token identifier (`<DEPT>-<3-digit seq>`, e.g. `"G-004"`). |
| `seq` | `number` | Monotonic per-department sequence number starting at `1`. |
| `dept` | `string` | Service code: `"G"`, `"E"`, `"D"`, or `"P"`. |
| `name` | `string` | Trimmed patient name (stored for check-in/staff counter; never rendered on `display.html`). |
| `phone` | `string` | Trimmed optional patient phone number (never rendered on `display.html`). |
| `type` | `string` | Visit type: `"walk-in"` or `"appointment"`. |
| `slot` | `string \| number \| Date \| null` | Raw appointment slot value when `type === "appointment"`, otherwise `null`. |
| `readyAt` | `number` | Epoch milliseconds used for ordering (`Date.now()` for walk-ins; parsed `slot` timestamp for appointments). |
| `priority` | `boolean` | `true` for senior citizen, pregnant, or urgent-care patients; otherwise `false`. |
| `status` | `string` | Lifecycle state: `"waiting"`, `"serving"`, `"done"`, or `"no-show"`. |
| `createdAt` | `number` | Epoch milliseconds when the token was issued. |
| `calledAt` | `number \| null` | Epoch milliseconds when `callNext` moved the token to `"serving"`, initially `null`. |
| `completedAt` | `number \| null` | Epoch milliseconds when `markDone` or `markNoShow` completed the token, initially `null`. |

## 4. Token Numbering, Queue Ordering, and Wait-Time Formula

### Services & Average Durations
Defined in `HCQueue.SERVICES` ([queue.js](file:///c:/Users/SAMBRHAM/Desktop/community%20project/queue.js#L6-L11)):
- `G` — General medicine (`8` min)
- `E` — Eye check (`6` min)
- `D` — Dental (`10` min)
- `P` — Child health (`7` min)

### Token Numbering
- Each call to `issueToken` increments `state.counters[dept]` by `1` (`nextSeq`) and formats `code` as `dept + "-" + String(nextSeq).padStart(3, "0")` (for example, `G-001`, `G-004`, and `G-1000` if `seq >= 1000`).

### Queue Ordering (`compareTokens`)
`waitingList(dept)` and `callNext(dept)` sort waiting tokens with `compareTokens(a, b)` ([queue.js](file:///c:/Users/SAMBRHAM/Desktop/community%20project/queue.js#L147-L160)) in strict precedence:
1. **Priority first**: `priority === true` precedes `priority === false`.
2. **Ready time ascending**: Earlier `readyAt` precedes later `readyAt` (`Date.now()` for `"walk-in"`; today's parsed local time, ISO timestamp, or epoch ms for `"appointment"`).
3. **Creation time ascending**: Earlier `createdAt` breaks ties.
4. **Sequence number ascending**: Lower `seq` breaks remaining ties deterministically.

### Wait-Time Formula (`estimateWait`)
Implemented in `estimateWait(tokenInput)` ([queue.js](file:///c:/Users/SAMBRHAM/Desktop/community%20project/queue.js#L320-L344)):
- If the token does not exist or `token.status !== "waiting"`, returns `0`.
- Otherwise, let `position` be the 0-based index of the token in `waitingList(dept)`, and `activeOffset` be `1` if `servingNow(dept)` is non-null (or `0` if the counter is free):

$$\text{estimatedWaitMinutes} = (\text{position} + \text{activeOffset}) \times \text{SERVICES}[\text{dept}].\text{avgMinutes}$$

## 5. Public API of `HCQueue`

Exported on `window.HCQueue` (and `module.exports` in CommonJS environments) in [queue.js](file:///c:/Users/SAMBRHAM/Desktop/community%20project/queue.js#L364-L376):

- `STORAGE_KEY` — Constant `localStorage` key string (`"hcq.v1"`).
- `SERVICES` — Frozen map of service codes (`G`, `E`, `D`, `P`) to `{ code, name, avgMinutes }`.
- `issueToken({ name, phone, dept, type, slot, priority })` — Validates inputs, creates a new `"waiting"` token with formatted code and `readyAt`, persists state, and returns a cloned token.
- `getToken(code)` — Performs a trimmed, case-insensitive lookup by exact token code and returns a cloned token or `null`.
- `waitingList(dept)` — Returns `"waiting"` tokens (filtered by `dept` if provided) sorted by priority, `readyAt`, `createdAt`, and `seq`.
- `servingNow(dept)` — Returns the currently `"serving"` token (or `null`) for `dept`, or an array of all `"serving"` tokens when `dept` is omitted.
- `callNext(dept)` — Promotes the first token from `waitingList(dept)` to `"serving"` if no token is currently serving in `dept`, otherwise returns `null`.
- `markDone(dept)` — Transitions the currently `"serving"` token in `dept` to `"done"` with `completedAt` timestamp, or returns `null`.
- `markNoShow(dept)` — Transitions the currently `"serving"` token in `dept` to `"no-show"` with `completedAt` timestamp, or returns `null`.
- `estimateWait(token)` — Computes estimated wait time in minutes for a waiting token object or code string (`0` if not waiting).
- `subscribe(listener)` — Registers a callback for state changes (both same-tab mutations and cross-tab `storage` events) and returns an `unsubscribe` function.

## 6. Cross-Tab Synchronization (`storage` Event)

1. When any tab mutates queue data via `issueToken`, `callNext`, `markDone`, or `markNoShow` (or clears `localStorage["hcq.v1"]` from `staff.html`), `localStorage` updates for that origin.
2. In the **same tab**, `queue.js` immediately invokes `notifyListeners(action, token, state)`, which calls every callback registered via `HCQueue.subscribe(...)` and dispatches a `CustomEvent("hcq:change")` on `window`.
3. In **all other open tabs** on the same browser origin, the browser fires a native `window` `"storage"` event. `queue.js` listens for `"storage"` events ([queue.js](file:///c:/Users/SAMBRHAM/Desktop/community%20project/queue.js#L356-L362)), filters for `event.key === "hcq.v1"` or `event.key === null` (fired on `localStorage.clear()` / key removal in some contexts), re-reads `localStorage["hcq.v1"]`, and calls `notifyListeners("storage", null, readState())`.
4. Subscribed controllers (`token.js`, `staff.js`, `display.js`, and `app.js`'s live summary) re-render their UI in place without page reloads.

