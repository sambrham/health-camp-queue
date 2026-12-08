# Viva Questions & Answers

### 1. Why did you use a priority queue instead of simple First-In, First-Out (FIFO)?
In a health camp, senior citizens, pregnant women, and urgent-care patients cannot safely wait behind routine check-ups, and scheduled appointment patients should be served near their slot time. In `server/db.js` (and `queue.js`'s `compareTokens`), waiting tokens are ordered by `priority DESC, ready_at ASC, created_at ASC, seq ASC`, so priority patients move to the front while non-priority walk-ins and appointments still keep a fair time order.

### 2. How do you guarantee two devices can never get the same token number?
Token numbering happens solely on the server inside a SQLite `BEGIN IMMEDIATE` transaction in `server/db.js` (`issueToken`). `BEGIN IMMEDIATE` acquires the SQLite write lock before reading and incrementing `counters.next_seq` for the department and inserting into `tokens`, so concurrent `POST /api/tokens` requests serialize cleanly and receive distinct sequential codes (`G-001`, `G-002`).

### 3. Why must the server decide token numbers and "Call next" instead of the browser?
If browsers picked token numbers or popped the next patient using local state, two phones or two staff tabs could issue duplicate codes (`G-001` twice) or call the same patient simultaneously. Making the Express + SQLite server the single source of truth ensures every device sees the exact same queue state.

### 4. How does `callNext` atomicity work in SQLite?
In `server/db.js`, `callNext(dept)` runs inside `withTransaction` (`BEGIN IMMEDIATE` … `COMMIT`). First it checks whether any row already has `status = 'serving'` for that department; if so, it returns `{ token: null, alreadyServing: true }`. Otherwise it selects the top waiting token (`LIMIT 1` ordered by `priority DESC, ready_at ASC, created_at ASC, seq ASC`) and sets `status = 'serving'` and `called_at = Date.now()` before releasing the lock.

### 5. What happens if two staff members click "Call next" at the exact same instant?
The first request acquires the `BEGIN IMMEDIATE` lock, promotes the top waiting token to `'serving'`, and commits. The second request then runs its check, sees a token is already `'serving'` for that department, and returns `{ token: null, alreadyServing: true }` instead of double-calling or skipping a patient.

### 6. How is the estimated wait time calculated?
In both `server/db.js` (`computePositionAndWait`) and `queue.js` (`offlineEstimateWait`), non-waiting tokens have `0` wait. For a waiting token at 0-based index `idx` in its department's sorted waiting list:
`estimatedWait = (idx + activeOffset) * SERVICES[dept].avgMinutes`,
where `activeOffset` is `1` if someone is currently being served at that counter (otherwise `0`), and `avgMinutes` is `8` (`G`), `6` (`E`), `10` (`D`), or `7` (`P`).

### 7. How do separate phones, the staff laptop, and the TV display stay in sync without reloading?
When the server is active, `queue.js` opens a Server-Sent Events (`EventSource`) stream at `GET /api/events`. Whenever a mutation occurs (`issue`, `callNext`, `callAgain`, `done`, `no-show`, `clear`), `server.js` broadcasts an `event: queue` message (`{ action, dept, code, ts }`) to all connected SSE clients, triggering `HCQueue.subscribe` callbacks on every open page to fetch fresh state and re-render.

### 8. What happens if the SSE connection drops or `EventSource` is unavailable?
In `queue.js` (`connectEvents`), if `EventSource` fires `onerror` (or is unsupported), the connection status switches to `"Live (3s poll)"` and `startPolling()` triggers subscriber refreshes every `3000` ms (`POLL_FALLBACK_MS`) until the SSE stream reconnects. `display.js` also runs a `30000` ms fallback refresh timer.

### 9. What happens if the server is not running or stops mid-use?
Pages load `<script src="api/boot.js">` before `defer` scripts. When served without the Node backend (e.g., static server or `file://`), `api/boot.js` fails and `queue.js` starts in `"Offline demo mode"` using `localStorage["hcq.v1"]` and same-browser `storage` events. If the server stops while a page is open, `apiFetch` catches the network error, closes SSE/polling, and switches the status badge to `"Offline demo mode"`.

### 10. Why use Node's built-in `node:sqlite` instead of packages like `sqlite3` or `better-sqlite3`?
Node `v26.14.0` ships `node:sqlite` (`DatabaseSync`) built into the runtime, so `server/` only needs `express` installed via `npm install` and requires no native C++ build tools (`node-gyp` / Visual Studio Build Tools) on Windows.

### 11. What data is stored in the SQLite database?
`server/data/queue.db` (WAL mode) has two tables:
- `counters(dept, next_seq)` tracking the last issued sequence number for `G`, `E`, `D`, and `P`.
- `tokens(code, seq, dept, name, phone, type, slot, ready_at, priority, status, created_at, called_at, completed_at)` storing every issued token and its timestamps.

### 12. How is patient privacy protected on the display board and in exports?
- **Display board (`GET /api/board` & `display.js`)**: `/api/board` only selects and returns `dept`, `name` (the service name), `avgMinutes`, `servingCode`, `nextUpCodes`, and `waitingCount`. SSE payloads (`broadcastEvent`) only send `{ action, dept, code, ts }`. Patient names and phone numbers never reach `display.html`.
- **CSV export (`GET /api/staff/export.csv`)**: Exports `token,service,visit_type,priority,issued_time,called_time,status`—omitting phone numbers and patient names completely.

### 13. How are staff actions protected from patients on public Wi-Fi?
Counter endpoints (`/api/counters/:dept/next`, `/again`, `/done`, `/skip`), `/api/admin/clear`, `/api/staff/verify`, `/api/staff/summary`, and `/api/staff/export.csv` are guarded by `requireStaffPin` in `server/server.js`, which checks the `X-Staff-Pin` header against `process.env.STAFF_PIN` using `crypto.timingSafeEqual`. If `STAFF_PIN` is unset, protected endpoints return `503` instead of falling back to a default PIN.

### 14. Why is the staff PIN stored in `sessionStorage` instead of `localStorage`?
In `queue.js` (`STAFF_PIN_SESSION_KEY = "hcq.staff.pin"`), storing the verified PIN in `sessionStorage` keeps it isolated to that single browser tab and automatically clears it when the tab/browser is closed—reducing the risk of someone using an unlocked counter later on a shared laptop.

### 15. How do you prevent a device from spamming fake tokens?
`POST /api/tokens` uses `createRateLimiter` in `server/server.js`, tracking request timestamps per client IP (`req.ip`) over a sliding 60-second window (default max `20` requests per minute). Requests beyond the limit receive HTTP `429` with a clear error message.

### 16. How is input validated on the client and server?
`token.js` validates fields inline before submitting and announces errors in `role="alert"` elements (`aria-invalid="true"`). Because client checks can be bypassed over HTTP, `server/db.js` (`validateTokenInput`) independently enforces: patient name length `2–80` characters, optional phone `7–15` digits matching `/^[+\d\s()-]+$/`, service in `G/E/D/P`, visit type `walk-in` or `appointment`, and a valid appointment `slot` when `type === "appointment"`.

### 17. How does flexible token lookup (`g4`, `G 4`, `G-004`) work?
Both `token.js` and `server/db.js` (`normalizeTokenCode`) match `/^\s*([GEDP])\s*[-\s]*0*(\d{1,4})\s*$/i`, strip leading zeros, reject numbers `< 1`, uppercase the service letter, and pad numbers under `1000` to 3 digits (`G-004`).

### 18. How is the Camp summary average wait calculated?
In `server/db.js` (`getSummary`), for every token with a non-null `called_at`, wait time is `Math.max(0, called_at - ready_at)` milliseconds (clamped at `0` so early-arriving appointments do not produce negative waits). The mean is divided by `60000` and rounded to 1 decimal place per service and overall (`null` if no tokens have been called).

### 19. What accessibility features are included?
Semantic landmarks, skip-to-content links (`#main-content`), `:focus-visible` outlines, a persistent **Large Text** toggle (`18px` → `21px`), `role="alert"` form errors, `aria-live="polite"` queue/board announcements, an accessible `role="alertdialog"` modal with `Escape`/`Tab` trapping, `@media (prefers-reduced-motion: reduce)`, `@media (prefers-color-scheme: dark)` on `display.html`, and `@media print` isolated tickets.

### 20. What are the main limitations and what would you add next?
Main limitations are single-laptop LAN hosting (requiring same Wi-Fi without client isolation), a single shared `STAFF_PIN`, in-memory rate limiting, and no SMS alerts. Next steps would be SMS/WhatsApp turn alerts, per-staff user accounts with audit logs, and optional multi-camp cloud sync with historical analytics.

---

## Limitations and Honest Notes

1. **Single Shared Staff PIN**: `STAFF_PIN` is one shared environment variable for the entire server rather than individual accounts per doctor or desk, so the database does not record *which* staff member clicked **Call next**.
2. **Same-Wi-Fi LAN Dependency**: Multi-device sync requires all phones, laptops, and TVs to reach the laptop's local IP on port `3000`. Guest Wi-Fi networks with **AP/Client Isolation** or Windows Firewall set to **Public** will block phones (documented in `RUNNING.md`).
3. **In-Memory Rate Limiter**: `createRateLimiter` stores IP timestamps in memory (`Map`), so counts reset if the server restarts, and multiple patient phones behind a single NAT/hotspot IP share the same `20/min` bucket.
4. **Offline Mode Does Not Reconcile**: If the server crashes mid-camp and a browser falls back to `"Offline demo mode"` (`localStorage`), tokens issued offline stay only in that browser and do not automatically sync back to SQLite when the server restarts.
5. **Public `GET /api/queue/:dept` Endpoint**: `GET /api/queue/:dept` is unauthenticated (like `/api/tokens/:code`) and returns patient `name`/`phone` fields in JSON for `staff.html` before or after PIN entry, whereas `GET /api/board` and `display.html` strictly omit names and phones.
6. **Untested / Pending Verification in This Environment**:
   - **Automated tests pending re-run from `C:\Projects\community project`**: Command execution (`run_command`) was unavailable in this session because its working directory was bound to a removed pre-move path. Therefore, the `ECONNRESET` fix in `tests/run_server_tests.js` and the new multi-device test `tests/run_multidevice_tests.js` have **not** been executed yet.
   - **Manual checklist (`M1`–`M7` in `docs/TEST_REPORT.md`)**: Physical ticket printing, interactive Fullscreen TV mode, audible `speechSynthesis` output, OS Dark Mode switching, reduced-motion behavior, physical keyboard walkthrough, and real multi-device Wi-Fi connectivity remain to be tested manually.
