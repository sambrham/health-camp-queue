# Digital Queue Management System for Health Camps — Project Report

---

## Cover Page

**Project Title:** Digital Queue Management System for Health Camps  
**Submitted by:** `[STUDENT NAME]`  
**USN:** `[USN]`  
**Section:** `[SECTION]`  
**Department / Institution:** `[DEPARTMENT AND INSTITUTION NAME]` `[CONFIRM]`  
**Academic Year:** `[ACADEMIC YEAR]` `[CONFIRM]`  
**Date:** `[SUBMISSION DATE]` `[CONFIRM]`  

---

## 1. Abstract

Community health camps often serve large numbers of patients across multiple consultation desks with limited infrastructure. Paper slips and verbal queue calling frequently lead to crowding, missed turns, unfair queue jumping, and confusion for elderly or urgent-care patients. This project implements a **Digital Queue Management System for Health Camps** using plain HTML5, CSS3, and vanilla JavaScript on the frontend (with zero frontend dependencies or build tools) paired with a lightweight **Node.js + Express + `node:sqlite`** server (`server/`).

The application provides four coordinated browser screens: a landing portal (`index.html`), a patient registration and token-lookup portal (`token.html`), a staff counter management console (`staff.html`), and a waiting-area TV display board (`display.html`). All screens share a client module (`queue.js`, exposed as `HCQueue`) backed by a **Node.js + Express + `node:sqlite`** server (`server/`) over local Wi-Fi, with Server-Sent Events (`GET /api/events`), 3-second polling fallback, and automatic `localStorage` (`"hcq.v1"`) offline demo fallback when the server is unreachable. The system supports four clinic services (`G` General medicine, `E` Eye check, `D` Dental, and `P` Child health), priority queuing, walk-in and scheduled appointment ordering, wait-time estimation, printable tickets, optional spoken token announcements, `STAFF_PIN` counter protection, camp summary statistics with phone-free CSV export, and privacy-preserving waiting-area displays.

---

## 2. Problem Statement and Objectives

### Problem Statement
Temporary community health camps typically rely on manual paper tokens or handwritten registers to coordinate patient flow across general medicine, eye check, dental, and child health counters. Without real-time visibility:
- Patients crowd around desks because they cannot tell how many people are ahead of them or when their number will be called.
- Priority patients (senior citizens, pregnant women, and urgent cases) and scheduled appointment holders are difficult to interleave fairly with walk-ins.
- Calling numbers verbally across noisy waiting areas causes missed turns and delays.
- Broadcasting patient names publicly compromises patient privacy.

### Objectives
1. **Orderly Multi-Service Check-In**: Issue structured per-service tokens (e.g., `G-004`) across four health camp services (`G`, `E`, `D`, `P`).
2. **Fair Queue Prioritization**: Prioritize senior citizens, pregnant patients, and urgent cases first, followed by walk-in arrival time or appointment slot time.
3. **Real-Time Multi-Device Synchronization**: Keep patient phones, staff counters, and waiting-area TV displays synchronized over local Wi-Fi using a single SQLite source of truth, Server-Sent Events (with 3-second polling fallback), and offline `localStorage` fallback.
4. **Accessibility & Readability**: Support large readable text, a user-controlled Large Text mode, full keyboard navigation, `aria-live` / `role="alert"` screen-reader announcements, and high-contrast light/dark display board themes.
5. **Privacy Protection**: Display only token numbers and service names—never patient names or phone numbers—on public waiting-area screens.

---

## 3. Antigravity Usage (Workflow and Prompts)

This project was developed using **Antigravity** in an iterative **Plan → Approve → Build → Verify** workflow:
1. **Plan & Ask/Clarify**: For each milestone, the agent inspected existing files, proposed a structured implementation plan artifact (`implementation_plan.md`) noting key design decisions (such as classic script exports for `file://` compatibility and in-page `role="alertdialog"` confirmation modals), and awaited explicit user approval before editing code.
2. **Agent Implementation**: After approval, the agent created or updated HTML, CSS, and JavaScript modules incrementally while tracking step checklists.
3. **Automated Verification**: After building each screen, the agent wrote and ran headless Chrome verification suites over a local HTTP server and reported exact observed assertion results.

### Prompts Used in This Project
1. **Main Landing Page**: *"Create the main page (index.html, with style.css and app.js) for a 'Digital Queue Management System for Health Camps'... Show me the plan first, then build, then open it in the browser to check it."*
2. **Shared Queue Data Module**: *"Add a shared data module, queue.js, used by token.html, staff.html and display.html. For now store data in localStorage under the key 'hcq.v1'... Show me the plan first, then build."*
3. **Patient Token Page**: *"Build the full token.html page using HCQueue from queue.js... Show me the plan first, then build, then run through these cases and report what you tested: walk-in, appointment, priority, invalid token code."*
4. **Staff Counter Page**: *"Build the full staff.html page using HCQueue from queue.js... Show me the plan first, then build, then run headless browser tests for: call next order (priority first), call again, mark done, no show, empty queue, and live update from a second tab."*
5. **Waiting-Area Display Board**: *"Build the full display.html page using HCQueue from queue.js... Show me the plan first, then build, then run headless browser tests for: empty board, token called from staff.html appears on the board without reload, next-up order with a priority token, a service going back to free after Mark done, and a check that no patient names appear in the page."*
6. **Finalization, Cleanup & Documentation**: *"PHASE 1: Integration check and cleanup ... PHASE 2: Project structure ... PHASE 3: Technical documentation ... PHASE 4: Test report ... PHASE 5: Report draft."*
7. **Multi-Device Server & `node:sqlite` Upgrade**: *"Upgrade the 'Digital Queue Management System for Health Camps' so several devices (phones, a staff laptop, a TV display) share one live queue... Store data in SQLite using the built-in node:sqlite module... Staff actions need a PIN from STAFF_PIN... Camp summary and Export CSV."*

---

## 4. System Architecture

The system uses a client–server architecture over local Wi-Fi with automatic single-device offline fallback:
- **Views (`index.html`, `token.html`, `staff.html`, `display.html`)**: Semantic HTML5 documents styled by a single shared stylesheet (`style.css`).
- **Page Controllers (`app.js`, `token.js`, `staff.js`, `display.js`)**: Handle DOM events, input validation, connection status badges, staff PIN unlock, accessibility announcements, printing, speech synthesis, and full-screen controls.
- **Client Queue Adapter (`queue.js` / `HCQueue`)**: Detects server availability via `/api/boot.js`, routes reads/mutations to REST endpoints with `EventSource` SSE updates (plus 3-second polling fallback), and falls back seamlessly to `localStorage["hcq.v1"]` in *Offline demo mode*.
- **Node.js Backend (`server/server.js` and `server/db.js`)**: Serves static pages and REST/SSE endpoints on `0.0.0.0`, enforces `STAFF_PIN` authentication and `POST /api/tokens` rate limiting, and persists all queue state inside SQLite (`node:sqlite`) `BEGIN IMMEDIATE` transactions.

For complete Mermaid architecture/data-flow diagrams, the SQLite schema, and API specifications, see [docs/ARCHITECTURE.md](ARCHITECTURE.md).

`[SCREENSHOT: System architecture or multi-tab browser setup showing token.html, staff.html, and display.html side by side]`

---

## 5. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Markup | HTML5 | Semantic landmarks, accessible forms, `role="alert"` / `aria-live` regions, `role="alertdialog"` modals |
| Styling | CSS3 (`style.css`) | CSS Grid/Flexbox responsive layouts, custom properties, `@media print`, `@media (prefers-color-scheme: dark)`, `@media (prefers-reduced-motion: reduce)` |
| Client Logic | Vanilla JavaScript (`queue.js`, `app.js`, `token.js`, `staff.js`, `display.js`) | REST/SSE client adapter, offline `localStorage` fallback, form validation, staff console, TV board |
| Backend Server | Node.js (`v26.14.0+`) + Express (`5.x`) | Static file hosting on `0.0.0.0`, REST API, SSE stream (`/api/events`), `STAFF_PIN` middleware, rate limiting |
| Database | SQLite (`node:sqlite` `DatabaseSync`) | Persistent WAL-mode storage (`server/data/queue.db`) with `BEGIN IMMEDIATE` atomic transactions |
| Browser APIs | `EventSource`, `fetch`, Web Storage, `speechSynthesis`, `window.print()`, Fullscreen API | Cross-device live sync, session PIN storage, spoken call-outs, ticket printing, TV full-screen |
| Testing | Node `node:test`, PowerShell `HttpListener`, Headless Chrome (`--headless=new`) | Server concurrency/security tests, multi-context SSE tests, and offline browser UI/a11y tests |

---

## 6. Implementation and Working

### 6.1 Home Portal (`index.html` and `app.js`)
The landing page introduces the system with a high-contrast header, a **Large Text** toggle button (`#text-size-toggle`) persisted in `localStorage["hqms-large-text"]`, a skip-to-content link, three large portal cards linking to `token.html`, `staff.html`, and `display.html`, and a four-step *How it works* strip (*Register → Get a token → Wait for your number → Get called*). `app.js` also enables `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End` keyboard navigation across the three portal cards while preserving standard `Tab` navigation.

`[SCREENSHOT: Home landing page (index.html) showing header, three entry cards, and How it works strip]`

### 6.2 Patient Check-In & Token Lookup (`token.html` and `token.js`)
The patient portal provides two workflows:
1. **Token Issuance (`#token-form`)**: Collects patient name (required), phone (optional, 7–15 digits if provided), clinic service (`G`, `E`, `D`, `P`), visit type (`Walk-in` or `Appointment`), conditional appointment time (`#appointment-time-group`, shown and required only when `Appointment` is chosen), and the priority checkbox (*"Senior citizen, pregnant, or needs urgent care"*). Validation errors display inline in `role="alert"` containers and move focus to the first invalid control.
2. **Token Lookup (`#lookup-form`) & Live Ticket Card (`#ticket-card`)**: Accepts canonical or shorthand codes (`G-004`, `g4`, `G 4`) normalized by `normalizeTokenCode`, looks up the token via `HCQueue.getTokenDetails`, and displays the large token code, live status badge (`Waiting`, `Your turn`, `Done`, `Missed`), position in line (`#position of waitingCount waiting`), and estimated wait (`estimatedWait`). Subscribing via `HCQueue.subscribe` re-fetches `HCQueue.getTokenDetails` whenever staff call or finish the token, and **Print ticket** invokes `window.print()` with `@media print` rules isolating `#ticket-card`.

`[SCREENSHOT: token.html showing registration form, Check my token box, and issued ticket card]`

`[SCREENSHOT: Print preview of token.html showing only the isolated ticket card]`

### 6.3 Staff Counter Console (`staff.html` and `staff.js`)
The staff console manages one selected service desk at a time (`G`, `E`, `D`, or `P`), remembering the last chosen service in `localStorage["hcq.staff.dept"]`. When connected to the Node server, counter actions, the **Camp summary** table, and **Export CSV** require entering the server's `STAFF_PIN` via `#staff-pin-form` (stored only in `sessionStorage["hcq.staff.pin"]`). It renders:
- **Now serving (`#serving-content`)**: Large active token code, patient name, visit type, and `Priority` badge, or `"No one at the counter. Press Call next."` when idle.
- **Action buttons**: **Call next**, **Call again**, **Mark done**, and **No show**, automatically disabling actions that are invalid in the current state. **Call again** triggers `POST /api/counters/:dept/again` (broadcasting a pulse/re-announcement to `display.html`) and speaks `"Token <DEPT> <N>, please come to the <Service> counter"` via `window.speechSynthesis` wrapped in `try/catch`. **No show** and **Clear all tokens** open an accessible `role="alertdialog"` confirmation modal supporting `Tab` trapping, `Escape` dismissal, and focus restoration.
- **Waiting list, Counter stats & Camp summary**: Fetches `HCQueue.getQueue(dept)` to list waiting tokens in priority-first order and display `Waiting`, `Seen`, and `Missed` counts for the active service, and calls `HCQueue.getSummary()` and `HCQueue.exportCsv()` for the **Camp summary** panel (`issued`, `seen`, `missed`, `waiting`, and real-timestamp `avgWaitMinutes` per service) and **Export CSV** download (`camp-queue-summary.csv`).

`[SCREENSHOT: staff.html showing active serving token, action buttons, counter stats, and waiting list]`

`[SCREENSHOT: staff.html confirmation dialog open for No show or Clear all tokens]`

### 6.4 Waiting-Area Display Board (`display.html` and `display.js`)
Designed to be read from several metres away on a monitor or TV, `display.html` displays a 2×2 responsive card grid (1 column on small screens) for all four services (`G`, `E`, `D`, `P`) fetched via `HCQueue.getBoard()` (`GET /api/board` online, or computed from `localStorage` offline). Each card renders the service name, `"Now serving"` in fluid `clamp(2.8rem, 6vw, 4.75rem)` typography (or `"Counter is free"`), the next three waiting tokens under `"Next up"`, and the total waiting count. The header displays the camp name, live current time, last-updated timestamp, connection status badge (`#connection-status`), **Back to Home**, **Large Text**, and a **Full screen / Exit full screen** button using the Fullscreen API. Newly called tokens (and `callAgain` SSE events) trigger a `.display-card--pulse` highlight (honoring `prefers-reduced-motion: reduce`) and an `aria-live="polite"` announcement. Updates arrive immediately through `HCQueue.subscribe` (SSE `GET /api/events` with a 3-second polling fallback in `queue.js`), plus a 30-second board refresh timer in `display.js`.

`[SCREENSHOT: display.html in light mode showing called token and Next up queue]`

`[SCREENSHOT: display.html in dark mode or full-screen TV view]`

---

## 7. Additional Features

- **Priority Queueing & Atomic Transactions**: Priority patients (`priority: true`) are placed ahead of non-priority walk-in and appointment tokens (`priority DESC, ready_at ASC, created_at ASC, seq ASC`), and SQLite `BEGIN IMMEDIATE` transactions prevent duplicate token codes or double-called patients under concurrent requests.
- **Staff PIN Protection & Rate Limiting**: Staff counter endpoints, camp summary, and CSV export require `X-Staff-Pin` matching `STAFF_PIN` (verified with `crypto.timingSafeEqual`), while `POST /api/tokens` is rate-limited per client IP (`429` above threshold).
- **Camp Summary & Privacy-Safe CSV Export**: Computes per-service and total `issued`, `seen`, `missed`, `waiting`, and average wait minutes from real `called_at - ready_at` timestamps, and exports `camp-queue-summary.csv` with **zero phone numbers or patient names**.
- **Spoken Counter Announcements**: **Call again** uses `window.speechSynthesis` to read token numbers clearly (e.g., `"Token G 3, please come to the General medicine counter"`) with graceful `try/catch` fallback.
- **Isolated Ticket Printing**: `@media print` rules hide headers, forms, navigation, and footers so patients receive a clean single-ticket printout.
- **Large Text Accessibility Mode**: `#text-size-toggle` increases root font size from `18px` to `21px` (`html.large-text`) and persists the setting across pages.
- **Display Board Privacy & Offline Fallback**: `GET /api/board` and `display.js` expose only token codes and service names (never patient names or phone numbers), while `queue.js` automatically falls back to *Offline demo mode* (`localStorage`) when the server is unreachable.

---

## 8. Testing and Results

In the prior browser-only phase, the four offline headless Chrome suites (`run_token_tests.ps1`, `run_staff_tests.ps1`, `run_display_tests.ps1`, `run_e2e_tests.ps1`) ran and passed **175 / 175 assertions** across 24 test cases (documented in [docs/TEST_REPORT.md](TEST_REPORT.md)).

Following the Phase 1–5 Node/SQLite server upgrade and folder move to `C:\Projects\community project`, two additional automated suites were added to `tests/`:
- `tests/run_server_tests.js` (`tests/run_server_tests.ps1`): Tests concurrent token issuance uniqueness, priority ordering, `callNext` transaction atomicity, `STAFF_PIN` enforcement (`401`/`503`), server input validation (`400`), `POST /api/tokens` rate limiting (`429`), `/api/board` privacy, summary calculations, phone-free CSV export, and `/api/admin/clear`. `[CONFIRM: pending execution after keep-alive ECONNRESET fix]`
- `tests/run_multidevice_tests.js` (`tests/run_multidevice_tests.ps1`): Launches 3 isolated Chromium `BrowserContext`s (`token.html`, `staff.html`, `display.html`) against the live server on port `3100` (CDP port `3101`) to verify cross-device SSE synchronization. `[CONFIRM: pending execution in C:\Projects\community project]`

**Note:** After moving the project to `C:\Projects\community project`, command execution could not run from the previous session's deleted workspace path, so `tests\run_all_tests.ps1` (all 6 suites) must be run directly inside `C:\Projects\community project` to record updated pass counts in [docs/TEST_REPORT.md](TEST_REPORT.md).

`[SCREENSHOT: Terminal output showing tests\run_all_tests.ps1 passing all suites]`

---

## 9. Challenges and Solutions

1. **ES Modules vs. `file://` Compatibility & Early Missing Local Runtimes**:
   - *Challenge*: In the initial static phase, neither Python nor Node.js was on PATH in that environment, and ES module `<script type="module">` tags are blocked by browser CORS policies over `file://`. Later, when Node.js `v26.14.0` was added for multi-device sharing, native SQLite C++ packages could require a compiler on Windows.
   - *Solution*: `queue.js` exposes `window.HCQueue` (plus `module.exports`) via `<script defer>` and detects the server via `/api/boot.js`, working seamlessly over `http://` and offline `file://`; on the server, Node's built-in `node:sqlite` (`DatabaseSync`) eliminated native addon compilation.
2. **Automated Browser Verification Without DevTools MCP**:
   - *Challenge*: The `chrome_devtools` MCP server was unavailable in the subagent environment during initial browser checks.
   - *Solution*: Built PowerShell + headless Chrome (`--headless=new --dump-dom`) test harnesses in `tests/` for offline suites and a Node CDP (`WebSocket` + `fetch`) harness (`tests/run_multidevice_tests.js`) for multi-device SSE testing.
3. **Confirmation Dialogs in Headless Browsers & Keyboard `Escape` Scope**:
   - *Challenge*: Native `window.confirm()` dialogs auto-dismiss in headless Chrome and lack customizable accessible styling. Additionally, during Phase 1 E2E testing, attaching the `Escape` key handler only to `#confirm-dialog` failed when focus was not inside the modal container.
   - *Solution*: Replaced `window.confirm()` with an in-page `role="alertdialog"` modal (`#confirm-backdrop` / `#confirm-dialog`) and moved the `Escape` and `Tab`-trap listener to `document` while the dialog is open, restoring focus to the triggering button on close.
4. **Testing Read-Only `window.speechSynthesis` in Chromium**:
   - *Challenge*: Direct assignment `window.speechSynthesis = mock` silently failed in Chrome because `speechSynthesis` is defined as a non-writable getter on `Window.prototype`.
   - *Solution*: Updated the staff test harness (`tests/test_staff.html`) to use `Object.defineProperty(staffWin, "speechSynthesis", { configurable: true, value: ... })` to verify spoken text and error handling accurately.
5. **PowerShell Test Runner Process & Argument Quoting Issues**:
   - *Challenge*: Early PowerShell test scripts hung when `Stop-Job` waited on blocking `HttpListener.GetContext()` calls, and `Start-Process` split arguments containing spaces. `[CONFIRM]` *(Whether Chrome or Edge was initially used in earlier failing drafts is recorded in scratch logs; final runners use `chrome.exe` with `BeginGetContext`.)*
   - *Solution*: Switched to an in-process synchronized PowerShell `Runspace` using non-blocking `BeginGetContext` + `AsyncWaitHandle.WaitOne(150)` and explicit quotes around `--user-data-dir` in `tests/run_browser_test.ps1`.
6. **HTTP Keep-Alive Socket Reuse (`ECONNRESET`) in `tests/run_server_tests.js`**:
   - *Challenge*: When Test 1 closed its server on port `3100` and Test 2 immediately started a new server on port `3100`, Node's `fetch` (`undici`) attempted to reuse a stale pooled HTTP/1.1 keep-alive connection from Test 1, failing with `TypeError: fetch failed ... read ECONNRESET`.
   - *Solution*: Updated `tests/run_server_tests.js` to call `server.closeAllConnections()` before `server.close(...)`, send `Connection: close` on test `fetch` requests, and run Test 2 on port `3102`. `[CONFIRM: pending re-run from C:\Projects\community project]`

---

## 10. Conclusion and Future Scope

The Digital Queue Management System for Health Camps meets all functional, accessibility, and privacy goals using lightweight web standards (zero frontend dependencies, paired with Express and built-in `node:sqlite` on the server). It demonstrates how community health camps can replace manual paper queues with an intuitive, responsive multi-device workflow over local Wi-Fi.

### Future Scope
- **SMS / WhatsApp Alerts**: Trigger automated notifications when a patient is 2–3 positions away from being called, reducing waiting-area crowding.
- **Role-Based Staff Accounts & Multi-Camp Cloud Sync**: Extend the single `STAFF_PIN` into per-doctor/per-desk accounts and optional cloud replication when internet is available across multiple camp sites.
- **Extended Camp Analytics**: Add historical multi-day trend charts, peak-hour arrival heatmaps, and printable PDF end-of-day reports on top of the current CSV export and live summary.

---

## 11. References and Appendix

### References
1. MDN Web Docs — *Window: localStorage property* and *Window: storage event*: https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API
2. MDN Web Docs — *Web Speech API (`SpeechSynthesis`)*: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis
3. MDN Web Docs — *Fullscreen API*: https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API
4. W3C WAI — *Web Content Accessibility Guidelines (WCAG) 2.1* & *ARIA Authoring Practices Guide (APG)*: https://www.w3.org/WAI/ARIA/apg/

### Appendix A: Project File Inventory
- **Application pages**: `index.html`, `token.html`, `staff.html`, `display.html`
- **Assets, scripts & styles**: `favicon.svg`, `queue.js`, `app.js`, `token.js`, `staff.js`, `display.js`, `style.css`
- **Backend server**: `server/package.json`, `server/package-lock.json`, `server/db.js`, `server/server.js`
- **Guides & repository files**: `README.md`, `RUNNING.md`, `LICENSE`, `.gitignore`
- **Automated tests**: `tests/test_token.html`, `tests/test_staff.html`, `tests/test_display.html`, `tests/test_e2e.html`, `tests/run_browser_test.ps1`, `tests/run_token_tests.ps1`, `tests/run_staff_tests.ps1`, `tests/run_display_tests.ps1`, `tests/run_e2e_tests.ps1`, `tests/run_server_tests.js`, `tests/run_server_tests.ps1`, `tests/run_multidevice_tests.js`, `tests/run_multidevice_tests.ps1`, `tests/run_all_tests.ps1`
- **Documentation & screenshots**: `docs/ARCHITECTURE.md`, `docs/TEST_REPORT.md`, `docs/PROJECT_REPORT.md`, `docs/screenshots/README.md`

### Appendix B: How to Run the Automated Tests
From the project root folder in PowerShell (requires Google Chrome installed at `C:\Program Files\Google\Chrome\Application\chrome.exe`):
```powershell
powershell -ExecutionPolicy Bypass -File "tests\run_all_tests.ps1"
```
Individual suites can also be run separately:
```powershell
powershell -ExecutionPolicy Bypass -File "tests\run_token_tests.ps1"
powershell -ExecutionPolicy Bypass -File "tests\run_staff_tests.ps1"
powershell -ExecutionPolicy Bypass -File "tests\run_display_tests.ps1"
powershell -ExecutionPolicy Bypass -File "tests\run_e2e_tests.ps1"
powershell -ExecutionPolicy Bypass -File "tests\run_server_tests.ps1"
powershell -ExecutionPolicy Bypass -File "tests\run_multidevice_tests.ps1"
```

