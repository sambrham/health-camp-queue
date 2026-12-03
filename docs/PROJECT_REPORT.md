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

Community health camps often serve large numbers of patients across multiple consultation desks with limited infrastructure. Paper slips and verbal queue calling frequently lead to crowding, missed turns, unfair queue jumping, and confusion for elderly or urgent-care patients. This project implements a **Digital Queue Management System for Health Camps** using plain HTML5, CSS3, and vanilla JavaScript with zero external dependencies or build tools.

The application provides four coordinated browser screens: a landing portal (`index.html`), a patient registration and token-lookup portal (`token.html`), a staff counter management console (`staff.html`), and a waiting-area TV display board (`display.html`). All screens share a common queue engine (`queue.js`, exposed as `HCQueue`) persisted in `localStorage` under the key `"hcq.v1"` and synchronized across open browser tabs through the native browser `storage` event. The system supports four clinic services (`G` General medicine, `E` Eye check, `D` Dental, and `P` Child health), priority queuing, walk-in and scheduled appointment ordering, wait-time estimation, printable tickets, optional spoken token announcements, and privacy-preserving waiting-area displays. Automated verification in headless Google Chrome across four test suites confirmed 175 passing assertions covering form validation, queue ordering, cross-tab synchronization, keyboard accessibility, WCAG color contrast, and display-board privacy.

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
3. **Real-Time Multi-View Synchronization**: Keep patient lookup, staff counters, and waiting-area display screens synchronized without page reloads using browser `localStorage` and `storage` events.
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

---

## 4. System Architecture

The system follows a modular, client-side Model-View-Controller-style separation:
- **Views (`index.html`, `token.html`, `staff.html`, `display.html`)**: Semantic HTML5 documents styled by a single shared stylesheet (`style.css`).
- **Page Controllers (`app.js`, `token.js`, `staff.js`, `display.js`)**: Handle DOM events, input validation, accessibility announcements, printing, speech synthesis, and full-screen controls.
- **Shared Queue Engine (`queue.js` / `HCQueue`)**: Single source of truth for token issuance, priority/ready-time sorting, counter transitions, wait-time estimation, and pub/sub notifications.
- **Browser Persistence & Sync**: JSON state stored in `localStorage["hcq.v1"]`, synchronized across open tabs on the same origin via `window` `"storage"` events.

For complete Mermaid architecture/data-flow diagrams, the token schema, and API specifications, see [docs/ARCHITECTURE.md](file:///c:/Users/SAMBRHAM/Desktop/community%20project/docs/ARCHITECTURE.md).

`[SCREENSHOT: System architecture or multi-tab browser setup showing token.html, staff.html, and display.html side by side]`

---

## 5. Technology Stack

| Layer | Technology | Purpose |
| :--- | :--- | :--- |
| Markup | HTML5 | Semantic landmarks, accessible forms, `role="alert"` / `aria-live` regions, `role="alertdialog"` modals |
| Styling | CSS3 (`style.css`) | CSS Grid/Flexbox responsive layouts, custom properties, `@media print`, `@media (prefers-color-scheme: dark)`, `@media (prefers-reduced-motion: reduce)` |
| Logic | Vanilla JavaScript (ES5/ES6 compatible browser JS) | Queue state management (`queue.js`), page controllers (`app.js`, `token.js`, `staff.js`, `display.js`) |
| Storage & Sync | Web Storage API (`localStorage`) + `StorageEvent` | Persistent client-side state (`"hcq.v1"`, `"hcq.staff.dept"`, `"hqms-large-text"`) and cross-tab live updates |
| Browser APIs | `window.speechSynthesis`, `window.print()`, Fullscreen API | Spoken counter announcements, isolated ticket printing, and TV display mode |
| Testing | PowerShell `HttpListener` + Headless Google Chrome (`--headless=new`) | Local static serving and automated DOM, E2E, keyboard, contrast, and cross-tab tests |

---

## 6. Implementation and Working

### 6.1 Home Portal (`index.html` and `app.js`)
The landing page introduces the system with a high-contrast header, a **Large Text** toggle button (`#text-size-toggle`) persisted in `localStorage["hqms-large-text"]`, a skip-to-content link, three large portal cards linking to `token.html`, `staff.html`, and `display.html`, and a four-step *How it works* strip (*Register → Get a token → Wait for your number → Get called*). `app.js` also enables `ArrowLeft`/`ArrowRight`/`ArrowUp`/`ArrowDown`/`Home`/`End` keyboard navigation across the three portal cards while preserving standard `Tab` navigation.

`[SCREENSHOT: Home landing page (index.html) showing header, three entry cards, and How it works strip]`

### 6.2 Patient Check-In & Token Lookup (`token.html` and `token.js`)
The patient portal provides two workflows:
1. **Token Issuance (`#token-form`)**: Collects patient name (required), phone (optional, 7–15 digits if provided), clinic service (`G`, `E`, `D`, `P`), visit type (`Walk-in` or `Appointment`), conditional appointment time (`#appointment-time-group`, shown and required only when `Appointment` is chosen), and the priority checkbox (*"Senior citizen, pregnant, or needs urgent care"*). Validation errors display inline in `role="alert"` containers and move focus to the first invalid control.
2. **Token Lookup (`#lookup-form`) & Live Ticket Card (`#ticket-card`)**: Accepts canonical or shorthand codes (`G-004`, `g4`, `G 4`) normalized by `normalizeTokenCode`, looks up the token via `HCQueue.getToken`, and displays the large token code, live status badge (`Waiting`, `Your turn`, `Done`, `Missed`), position in line, and estimated wait from `HCQueue.estimateWait`. Subscribing via `HCQueue.subscribe` updates the ticket card live whenever staff call or finish the token, and **Print ticket** invokes `window.print()` with `@media print` rules isolating `#ticket-card`.

`[SCREENSHOT: token.html showing registration form, Check my token box, and issued ticket card]`

`[SCREENSHOT: Print preview of token.html showing only the isolated ticket card]`

### 6.3 Staff Counter Console (`staff.html` and `staff.js`)
The staff console manages one selected service desk at a time (`G`, `E`, `D`, or `P`), remembering the last chosen service in `localStorage["hcq.staff.dept"]`. It renders:
- **Now serving (`#serving-content`)**: Large active token code, patient name, visit type, and `Priority` badge, or `"No one at the counter. Press Call next."` when idle.
- **Action buttons**: **Call next**, **Call again**, **Mark done**, and **No show**, automatically disabling actions that are invalid in the current state. **Call again** speaks `"Token <DEPT> <N>, please come to the <Service> counter"` via `window.speechSynthesis` wrapped in `try/catch`. **No show** and **Clear all tokens** open an accessible `role="alertdialog"` confirmation modal supporting `Tab` trapping, `Escape` dismissal, and focus restoration.
- **Waiting list & Counter stats**: Lists `HCQueue.waitingList(dept)` in priority-first order and displays `Waiting`, `Seen`, and `Missed` counts for the active service, updated live via `HCQueue.subscribe`.

`[SCREENSHOT: staff.html showing active serving token, action buttons, counter stats, and waiting list]`

`[SCREENSHOT: staff.html confirmation dialog open for No show or Clear all tokens]`

### 6.4 Waiting-Area Display Board (`display.html` and `display.js`)
Designed to be read from several metres away on a monitor or TV, `display.html` displays a 2×2 responsive card grid (1 column on small screens) for all four services (`G`, `E`, `D`, `P`). Each card renders the service name, `"Now serving"` in fluid `clamp(2.8rem, 6vw, 4.75rem)` typography (or `"Counter is free"`), the next three waiting tokens under `"Next up"`, and the total waiting count. The header displays the camp name, live current time, last-updated timestamp, **Back to Home**, **Large Text**, and a **Full screen / Exit full screen** button using the Fullscreen API. Newly called tokens trigger a `.display-card--pulse` highlight (honoring `prefers-reduced-motion: reduce`) and an `aria-live="polite"` announcement. A 30-second interval provides a fallback refresh alongside `HCQueue.subscribe`.

`[SCREENSHOT: display.html in light mode showing called token and Next up queue]`

`[SCREENSHOT: display.html in dark mode or full-screen TV view]`

---

## 7. Additional Features

- **Priority Queueing**: Priority patients (`priority: true`) are placed ahead of non-priority walk-in and appointment tokens in `compareTokens`, while preserving ready-time order within each tier.
- **Spoken Counter Announcements**: **Call again** uses `window.speechSynthesis` to read token numbers clearly (e.g., `"Token G 3, please come to the General medicine counter"`) with graceful `try/catch` fallback.
- **Isolated Ticket Printing**: `@media print` rules hide headers, forms, navigation, and footers so patients receive a clean single-ticket printout.
- **Large Text Accessibility Mode**: `#text-size-toggle` increases root font size from `18px` to `21px` (`html.large-text`) and persists the setting across pages.
- **Display Board Privacy**: `display.js` reads only `token.code` and never renders `token.name` or `token.phone` into the DOM, verified by automated privacy assertions.

---

## 8. Testing and Results

Four automated headless Google Chrome suites (`tests/run_all_tests.ps1`) were executed after all code and cleanup changes, achieving **175 passing assertions out of 175 (0 failures)** across 24 test cases:
- `run_token_tests.ps1`: **30 / 30** assertions passed (form validation, walk-in, appointment time toggle/issuance, priority ordering, flexible lookup `g 2` / `g3`, live status transitions, invalid lookup errors).
- `run_staff_tests.ps1`: **34 / 34** assertions passed (empty queue disabled states, service persistence, live cross-tab updates from `token.html`, priority call-next order, `speechSynthesis` call-out + error fallback, mark done, no-show confirmation cancel/confirm, clear all tokens, `aria-live` updates).
- `run_display_tests.ps1`: **37 / 37** assertions passed (empty 4-card board, header clocks/fullscreen button, live update from `staff.html` without reload, `.display-card--pulse`, `aria-live` announcement, top-3 priority next-up order, privacy check ensuring 0 names/phones appear, return to `"Counter is free"` on mark done, and `scrollWidth <= clientWidth` at `1280px` and `375px`).
- `run_e2e_tests.ps1`: **74 / 74** assertions passed (end-to-end flow across all 4 pages, header/navigation/footer consistency, keyboard skip links/`Tab` reachability/`ArrowRight`/`Escape` focus restoration, and measured WCAG contrast ratios ranging from `6.37:1` to `16.04:1`).

Full test tables and the remaining manual checklist (physical printing, full-screen toggle, speaker audio, OS dark mode) are documented in [docs/TEST_REPORT.md](file:///c:/Users/SAMBRHAM/Desktop/community%20project/docs/TEST_REPORT.md).

`[SCREENSHOT: Terminal output showing tests\run_all_tests.ps1 passing all 4 suites]`

---

## 9. Challenges and Solutions

1. **ES Modules vs. `file://` Compatibility & Missing Local Runtimes**:
   - *Challenge*: Neither Python nor Node.js was installed on PATH in the development environment, and ES module `<script type="module">` tags are blocked by browser CORS policies when pages are opened directly over `file://`.
   - *Solution*: `queue.js` was implemented as a plain IIFE exposing `window.HCQueue` (plus `module.exports` for CommonJS), allowing `<script defer>` to work on both `file://` and `http://`. Local HTTP testing was handled using Windows PowerShell's built-in `System.Net.HttpListener`.
2. **Automated Browser Verification Without DevTools MCP**:
   - *Challenge*: The `chrome_devtools` MCP server was unavailable in the subagent environment during initial browser checks.
   - *Solution*: Built a dedicated PowerShell + headless Chrome (`--headless=new --dump-dom`) test harness in `tests/` serving the project over `127.0.0.1` so real DOM, CSS, `localStorage`, and cross-window `storage` events could be verified automatically.
3. **Confirmation Dialogs in Headless Browsers & Keyboard `Escape` Scope**:
   - *Challenge*: Native `window.confirm()` dialogs auto-dismiss in headless Chrome and lack customizable accessible styling. Additionally, during Phase 1 E2E testing, attaching the `Escape` key handler only to `#confirm-dialog` failed when focus was not inside the modal container.
   - *Solution*: Replaced `window.confirm()` with an in-page `role="alertdialog"` modal (`#confirm-backdrop` / `#confirm-dialog`) and moved the `Escape` and `Tab`-trap listener to `document` while the dialog is open, restoring focus to the triggering button on close.
4. **Testing Read-Only `window.speechSynthesis` in Chromium**:
   - *Challenge*: Direct assignment `window.speechSynthesis = mock` silently failed in Chrome because `speechSynthesis` is defined as a non-writable getter on `Window.prototype`.
   - *Solution*: Updated the staff test harness (`tests/test_staff.html`) to use `Object.defineProperty(staffWin, "speechSynthesis", { configurable: true, value: ... })` to verify spoken text and error handling accurately.
5. **PowerShell Test Runner Process & Argument Quoting Issues**:
   - *Challenge*: Early PowerShell test scripts hung when `Stop-Job` waited on blocking `HttpListener.GetContext()` calls, and `Start-Process` split arguments containing spaces. `[CONFIRM]` *(Whether Chrome or Edge was initially used in earlier failing drafts is recorded in scratch logs; final runners use `chrome.exe` with `BeginGetContext`.)*
   - *Solution*: Switched to an in-process synchronized PowerShell `Runspace` using non-blocking `BeginGetContext` + `AsyncWaitHandle.WaitOne(150)` and explicit quotes around `--user-data-dir` in `tests/run_browser_test.ps1`.

---

## 10. Conclusion and Future Scope

The Digital Queue Management System for Health Camps meets all functional, accessibility, and privacy goals using lightweight, zero-dependency web standards. It demonstrates how community health camps can replace manual paper queues with an intuitive, responsive multi-screen workflow running in a standard browser.

### Future Scope
- **Backend & Database Integration**: Replace `localStorage["hcq.v1"]` with a REST or WebSocket backend backed by PostgreSQL or SQLite so queue state persists across devices and survives browser resets.
- **Multi-Device Real-Time Sync**: Use WebSockets or Server-Sent Events (SSE) so separate reception laptops, doctor tablets, and waiting-room TVs synchronize across a local Wi-Fi network or cloud host.
- **SMS / WhatsApp Alerts**: Trigger automated notifications when a patient is 2–3 positions away from being called, reducing waiting-area crowding.
- **Camp Analytics & Reporting**: Export daily throughput, average service duration vs. estimates, peak-hour load, and no-show rates by department for camp organizers.

---

## 11. References and Appendix

### References
1. MDN Web Docs — *Window: localStorage property* and *Window: storage event*: https://developer.mozilla.org/en-US/docs/Web/API/Web_Storage_API
2. MDN Web Docs — *Web Speech API (`SpeechSynthesis`)*: https://developer.mozilla.org/en-US/docs/Web/API/SpeechSynthesis
3. MDN Web Docs — *Fullscreen API*: https://developer.mozilla.org/en-US/docs/Web/API/Fullscreen_API
4. W3C WAI — *Web Content Accessibility Guidelines (WCAG) 2.1* & *ARIA Authoring Practices Guide (APG)*: https://www.w3.org/WAI/ARIA/apg/

### Appendix A: Repository & Deployment Links
- **GitHub Repository:** `[GITHUB URL]`
- **Live Demo (Static Hosting):** `[LIVE DEMO URL]`

### Appendix B: Project File Inventory
- **Application pages**: `index.html`, `token.html`, `staff.html`, `display.html`, `404.html`
- **Assets, scripts & styles**: `favicon.svg`, `queue.js`, `app.js`, `token.js`, `staff.js`, `display.js`, `style.css`
- **Repository & deployment**: `README.md`, `DEPLOYMENT.md`, `LICENSE`, `.gitignore`
- **Automated tests**: `tests/test_token.html`, `tests/test_staff.html`, `tests/test_display.html`, `tests/test_e2e.html`, `tests/run_browser_test.ps1`, `tests/run_token_tests.ps1`, `tests/run_staff_tests.ps1`, `tests/run_display_tests.ps1`, `tests/run_e2e_tests.ps1`, `tests/run_all_tests.ps1`
- **Documentation & screenshots**: `docs/ARCHITECTURE.md`, `docs/TEST_REPORT.md`, `docs/PROJECT_REPORT.md`, `docs/screenshots/README.md`

### Appendix C: How to Run the Automated Tests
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
```

