# Test Report — Digital Queue Management System for Health Camps

## Execution Summary
- **Command**: `powershell -ExecutionPolicy Bypass -File "tests\run_all_tests.ps1"`
- **Environment**: Windows, local PowerShell `HttpListener` (`127.0.0.1`), headless Google Chrome (`--headless=new`)
- **Total Suites Executed**: `4` (`run_token_tests.ps1`, `run_staff_tests.ps1`, `run_display_tests.ps1`, `run_e2e_tests.ps1`)
- **Total Automated Assertions**: **175** (`30` + `34` + `37` + `74`)
- **Passed**: **175** | **Failed**: **0**

---

## Automated Test Results

| # | Test Case | Page | Steps | Expected Result | Actual Result | Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| 1 | Empty form validation | `token.html` | Submit `#token-form` with empty name and service | `role="alert"` errors appear on name & service; `aria-invalid="true"`; appointment time stays hidden | Errors rendered, `aria-invalid="true"` set, `#appointment-time-group` hidden (3 assertions) | **PASS** |
| 2 | Issue walk-in token | `token.html` | Enter `Asha Devi`, phone `9876543210`, service `G`, walk-in, submit | Ticket card shows `G-001`, `General medicine (G)`, `Walk-in`, `Waiting`, `#1 of 1 waiting`, `0 min (next up)` | All 8 ticket card assertions matched exact values (8 assertions) | **PASS** |
| 3 | Appointment time requirement & issuance | `token.html` | Select `Appointment`, submit empty time, then enter `23:50` for `Ravi Kumar` (`G`) and submit | Time field becomes visible & required; empty submit triggers `role="alert"`; valid submit issues `G-002` at `#2 of 2 waiting`, `8 min` wait | Empty slot errored; `G-002` issued with `Appointment (23:50)`, `#2 of 2 waiting`, `8 min` (6 assertions) | **PASS** |
| 4 | Priority token ordering & wait update | `token.html` | Issue `Meera Bai` (`G`, walk-in, priority checked) | `G-003` issued with `Walk-in · Priority`, placed `#1 of 3 waiting`, `0 min (next up)` | Placed at `#1 of 3 waiting`, `0 min (next up)` (4 assertions) | **PASS** |
| 5 | Flexible token lookup & live status sync | `token.html` | Look up `"g 2"` and `"g3"`; run `callNext("G")`, `markDone("G")`, `callNext("G")`, `markNoShow("G")`; look up `"G 1"` | `g 2` shows `G-002` (`16 min`); `g3` updates live via `subscribe` to `Your turn` then `Done`; `G 1` shows `Missed` | All status transitions and normalized lookups matched (6 assertions) | **PASS** |
| 6 | Invalid token code lookup | `token.html` | Submit `""`, `"X-999"`, and unissued `"g4"` in `#lookup-form` | Each shows `role="alert"` error (`aria-invalid="true"`, format error, not-found for `G-004`) | All 3 invalid lookup cases displayed expected error messages (3 assertions) | **PASS** |
| 7 | Empty staff queue & disabled buttons | `staff.html` | Open `staff.html` with empty `hcq.v1` | `"No one at the counter. Press Call next."`; all 5 action/clear buttons disabled; empty list notice visible | Empty prompt shown and all 5 buttons disabled (7 assertions) | **PASS** |
| 8 | Service picker persistence | `staff.html` | Change `#staff-dept` to `"D"` | `localStorage["hcq.staff.dept"]` stores `"D"` | Verified `localStorage["hcq.staff.dept"] === "D"` (1 assertion) | **PASS** |
| 9 | Cross-tab sync from `token.html` to `staff.html` | `staff.html` | Issue `G-001` (walk-in), `G-002` (appt `23:50`), `G-003` (priority) in `token.html` iframe | `staff.html` updates via `storage` event without reload; order `G-003` (`Priority`), `G-001`, `G-002`; `Waiting=3` | All 3 tokens rendered in priority-first order; `Waiting=3, Seen=0, Missed=0` (6 assertions) | **PASS** |
| 10 | Call next (priority first) | `staff.html` | Click **Call next** (`G`) | `G-003` (`Meera Bai`, `Priority`) moves to Now serving; **Call next** disabled; other 3 buttons enabled; `Waiting=2` | `G-003` served; button states and `Waiting=2` verified (4 assertions) | **PASS** |
| 11 | Call again & speech error handling | `staff.html` | Spy on `speechSynthesis.speak`, click **Call again**, then force `speak()` to throw and click again | Speaks `"Token G 3, please come to the General medicine counter"`; thrown error caught cleanly | Exact spoken string recorded; throwing `speak()` did not crash (2 assertions) | **PASS** |
| 12 | Mark done | `staff.html` | Click **Mark done** | Counter clears to empty prompt; `Seen=1`, `Waiting=2`; **Call next** re-enabled | Counter cleared, `Seen=1, Waiting=2`, **Call next** enabled (3 assertions) | **PASS** |
| 13 | No show confirmation dialog | `staff.html` | Call `G-001`, click **No show**, click **Cancel**, click **No show**, click **Confirm** | Cancel keeps `G-001` serving; Confirm clears counter and sets `Missed=1` | Dialog opened, Cancel preserved `G-001`, Confirm cleared counter and set `Missed=1` (4 assertions) | **PASS** |
| 14 | Drain queue & Clear all tokens | `staff.html` | Call & finish `G-002`, click **Clear all tokens**, confirm, check `#staff-announcer` | Stats reset to `0/0/0`, **Clear all** disabled, `#staff-announcer` reads `"All tokens cleared."` | All stats `0`, button disabled, `aria-live` text verified (7 assertions) | **PASS** |
| 15 | Empty display board & header clocks | `display.html` | Open `display.html` with empty `hcq.v1` | All 4 cards (`G`, `E`, `D`, `P`) show `"Counter is free"`, `"0 waiting"`, `"None waiting"`; clocks & Full screen button shown | All 4 cards and header elements verified (18 assertions) | **PASS** |
| 16 | Live update & pulse on `Call next` from `staff.html` | `display.html` | Issue tokens (`G-001`..`G-004`), click **Call next** on `staff.html` | `display.html` updates via `storage` event to `G-003`, adds `.display-card--pulse`, announces `"Now serving G-003 at General medicine."` | `G-003` displayed, `.display-card--pulse` applied, `aria-live` updated (3 assertions) | **PASS** |
| 17 | Next-up order (max 3, priority first) | `display.html` | Issue priority `G-005` while `G-001`, `G-002`, `G-004` wait | `"Next up"` shows 3 pills: `G-005`, `G-001`, `G-004`; waiting count shows `"4 waiting"` | 3 pills rendered in exact order `G-005, G-001, G-004` (`4 waiting`) (3 assertions) | **PASS** |
| 18 | Privacy check (no names or phones) | `display.html` | Inspect `body.textContent` and `body.innerHTML` for 5 issued names and 5 phones | Zero patient names or phone numbers appear anywhere on `display.html` | All 5 names and 5 phone numbers absent from text and HTML (10 assertions) | **PASS** |
| 19 | Counter returns to free after Mark done | `display.html` | Click **Mark done** on `staff.html` | `G` card on `display.html` returns to `"Counter is free"` | `G` card displayed `"Counter is free"` without reload (1 assertion) | **PASS** |
| 20 | Responsive layout (no horizontal overflow) | `display.html` | Measure `scrollWidth <= clientWidth` at `1280px` and `375px` | No horizontal overflow at either viewport | `scrollWidth <= clientWidth` passed at `1280px` and `375px` (2 assertions) | **PASS** |
| 21 | Header, navigation, and footer consistency | All 4 pages | Inspect `<header h1>`, `<footer>`, `#text-size-toggle`, and `Back to Home` link across all 4 pages | Consistent project title, footer, toggle, and `Back to Home` links on subpages | All 11 consistency assertions passed (11 assertions) | **PASS** |
| 22 | Keyboard accessibility audit | All 4 pages | Check skip links, `#main-content` `tabindex="-1"`, focusable `tabIndex >= 0`, `ArrowRight` on `index.html`, `Escape` on `staff.html` dialog | Skip links valid; all controls focusable; `ArrowRight` moves card focus; `Escape` closes dialog and restores focus | All 39 keyboard assertions passed (39 assertions) | **PASS** |
| 23 | WCAG color contrast audit | All 4 pages | Compute contrast ratios from `getComputedStyle` across headers, cards, badges, buttons, and display tokens | All normal text `>= 4.5:1`; all large text `>= 3.0:1` | Measured `6.37:1` to `16.04:1` across all 12 sampled elements (12 assertions) | **PASS** |
| 24 | Full end-to-end cross-page workflow | All 4 pages | Walk-in + appt + priority on `token.html` -> Call/Call again/Done/No show on `staff.html` -> verify `display.html` & `token.html` lookup after each step | Every step synchronizes accurately across `token.html`, `staff.html`, and `display.html` | All 12 E2E step assertions passed (12 assertions) | **PASS** |

**Total Automated Count**: **24 test cases / 175 assertions — 175 Passed, 0 Failed.**

---

## Manual Verification Checklist

Complete these checks manually in a desktop/mobile browser since headless automation does not verify physical hardware output, OS theme switches, or real-user keyboard/audio experience:

| # | Area | Manual Check Steps | Expected Result | Actual Result | Pass / Fail | Notes |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| M1 | Ticket printing (`token.html`) | Issue a token, click **Print ticket**, and inspect the print preview dialog. | Only the bordered ticket card (`#ticket-card`) appears; header, forms, lookup box, and footer are hidden. | | | |
| M2 | Full-screen TV mode (`display.html`) | Click **Full screen**, verify TV layout, then press `Esc` or click **Exit full screen**. | Enters browser full-screen mode cleanly; button toggles between **Full screen** and **Exit full screen**. | | | |
| M3 | Speech synthesis audio (`staff.html`) | Call a patient and click **Call again** with computer speakers on. | Audible spoken call-out: *"Token G 3, please come to the General medicine counter"*. | | | |
| M4 | OS dark theme (`display.html`) | Switch Windows/macOS appearance to Dark Mode while `display.html` is open. | Dark canvas (`#081217`), dark cards (`#102029`), bright mint token numbers (`#6ee7d8`), and crisp white text render with high contrast. | | | |
| M5 | Reduced motion (`display.html`) | Enable OS *Reduce motion* setting, then call a new token from `staff.html`. | Card border highlights statically without pulsing keyframe animation. | | | |
| M6 | Physical keyboard-only walkthrough | Navigate all 4 pages using only `Tab`, `Shift+Tab`, `ArrowLeft/Right`, `Enter`, `Space`, and `Escape`. | Visible yellow/dark focus rings appear on every interactive control with no keyboard traps. | | | |
| M7 | Real multi-tab & mobile viewport check | Open `token.html`, `staff.html`, and `display.html` in 3 separate tabs of the same browser; also resize `index.html` and `token.html` to mobile width. | Tabs update live without reload; mobile viewports wrap cleanly without horizontal scrolling. | | | |

