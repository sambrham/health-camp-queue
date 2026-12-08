# Digital Queue Management System for Health Camps

A lightweight, accessible queue management web application for community health camps. It supports multi-device live queue sharing over local Wi-Fi using a **Node.js + Express + `node:sqlite`** server (with automatic `localStorage` offline demo fallback when opened without the server).

## What It Does
- **Patient check-in & lookup (`token.html`)**: Patients register for one of four clinic services (`G` General medicine, `E` Eye check, `D` Dental, `P` Child health), choose walk-in or scheduled appointment, flag priority need (*Senior citizen, pregnant, or needs urgent care*), view estimated wait times, look up existing tokens (`G-004`, `g4`, or `G 4`), and print a clean ticket.
- **Staff counter console (`staff.html`)**: Protected by a session-scoped `STAFF_PIN` when connected to the server. Staff select a service counter, view the active token and priority-ordered waiting list, call the next patient, repeat spoken announcements via `speechSynthesis`, mark visits as done or no-show (with confirmation), view per-service and camp-wide summary metrics, export a phone-number-free CSV (`camp-queue-summary.csv`), and clear all tokens when a camp ends.
- **Waiting-area display board (`display.html`)**: Publicly displays `"Now serving"` and the next 3 waiting token numbers per service in large high-contrast typography (light and dark system themes), highlights newly called tokens, supports full-screen TV display, and hides all patient names and phone numbers.

## Tech Stack
- **Frontend Markup & Styles**: Semantic HTML5 (`index.html`, `token.html`, `staff.html`, `display.html`) and plain CSS3 (`style.css`) with CSS Grid/Flexbox, `@media print`, `@media (prefers-color-scheme: dark)`, and `@media (prefers-reduced-motion: reduce)`
- **Frontend Logic**: Vanilla JavaScript (`queue.js`, `app.js`, `token.js`, `staff.js`, `display.js`) with Server-Sent Events (`EventSource`), 3-second polling fallback, and `localStorage` offline demo fallback
- **Backend Server (`server/`)**: Node.js (`v26.14.0+`), Express (`5.x`), and Node's built-in `node:sqlite` (`DatabaseSync`) with SQLite WAL mode and `BEGIN IMMEDIATE` transactions
- **Browser APIs**: `EventSource` (SSE), `fetch`, Web Storage (`localStorage` / `sessionStorage`), `window.speechSynthesis`, `window.print()`, and Fullscreen API
- **Automated Testing**: Node `node:test`, PowerShell `HttpListener`, headless Google Chrome (`--headless=new`), and Chrome DevTools Protocol (`tests/`)

## How to Run Locally
1. Open PowerShell in the project folder (`C:\Projects\community project`) and install server dependencies (one time):
   ```powershell
   cd server
   npm install
   ```
2. Set the staff PIN and start the server:
   ```powershell
   $env:STAFF_PIN = "1234"
   npm start
   ```
3. Open the printed **Local URL** (`http://localhost:3000`) on the laptop, or open the printed **Network URL** (`http://<LAPTOP-IP>:3000`) from phones and TVs on the same Wi-Fi.

See [RUNNING.md](RUNNING.md) for camp Wi-Fi setup, Windows Firewall rules, and troubleshooting.

## Running Automated Tests
Headless Google Chrome test suites live in [tests/](tests/):
```powershell
powershell -ExecutionPolicy Bypass -File "tests\run_all_tests.ps1"
```
Individual suites: `run_token_tests.ps1`, `run_staff_tests.ps1`, `run_display_tests.ps1`, `run_e2e_tests.ps1`, `run_server_tests.ps1` (or `node tests\run_server_tests.js`), and `run_multidevice_tests.ps1` (or `node tests\run_multidevice_tests.js`).

## Folder Structure
```text
.
├── index.html              # Entry point: home portal and "How it works" overview
├── token.html              # Patient token issuance, lookup, and printable ticket
├── staff.html              # Staff counter console, camp summary, and CSV export
├── display.html            # Waiting-area live TV display board
├── favicon.svg             # Medical cross vector favicon
├── queue.js                # Shared HCQueue client (REST + SSE + 3s poll + localStorage fallback)
├── app.js                  # Shared UI helpers (large-text toggle, connection badge, card keys)
├── token.js                # Patient form validation, token lookup, and live ticket updates
├── staff.js                # Staff PIN unlock, counter actions, speech, summary, and CSV export
├── display.js              # Display board rendering, clock, fullscreen, and pulse alerts
├── style.css               # Shared responsive, high-contrast, light/dark, and print styles
├── README.md               # Project overview, local setup, and limitations
├── RUNNING.md              # Camp LAN setup, Windows Firewall, and troubleshooting guide
├── LICENSE                 # MIT License
├── .gitignore              # Git ignore rules for Windows, VS Code, Node, SQLite, and test outputs
├── server/
│   ├── package.json        # Server dependencies (express) and npm start script
│   ├── package-lock.json   # Locked Express dependency tree
│   ├── db.js               # node:sqlite store, transactions, validation, summary, and CSV export
│   └── server.js           # Express REST API, SSE stream, PIN auth, rate limiting, and static host
├── docs/
│   ├── ARCHITECTURE.md     # System diagrams, data model, ordering rules, and API reference
│   ├── TEST_REPORT.md      # Automated test results and manual verification checklist
│   ├── PROJECT_REPORT.md   # Complete academic/project report draft
│   └── screenshots/
│       └── README.md       # Expected screenshot filenames for documentation
└── tests/
    ├── test_token.html     # Token page assertions
    ├── test_staff.html     # Staff page & cross-tab storage assertions
    ├── test_display.html   # Display board, privacy & overflow assertions
    ├── test_e2e.html       # End-to-end flow, keyboard & contrast assertions
    ├── run_browser_test.ps1
    ├── run_token_tests.ps1
    ├── run_staff_tests.ps1
    ├── run_display_tests.ps1
    ├── run_e2e_tests.ps1
    ├── run_server_tests.js
    ├── run_server_tests.ps1
    ├── run_multidevice_tests.js
    ├── run_multidevice_tests.ps1
    └── run_all_tests.ps1
```

## The Four Screens
1. **Home ([index.html](index.html))**: Entry cards to Patient Check-In, Staff Counter, and Display Board, plus the 4-step *How it works* strip.
2. **Get a Token ([token.html](token.html))**: Walk-in/appointment registration, priority flag, live token lookup (`G-004` / `g4` / `G 4`), estimated wait, and ticket printing.
3. **Staff Counter ([staff.html](staff.html))**: Session PIN unlock, service switcher, *Now serving* panel, **Call next / Call again / Mark done / No show** actions, priority-sorted waiting list, stats, **Camp summary**, **Export CSV**, and **Clear all tokens**.
4. **Display Board ([display.html](display.html))**: 4-service live grid with large token numbers, next 3 tokens, header clock/last-updated timestamps, full-screen mode, and token-only privacy.

## Known Limitations
- **Local-network / single-server scope**: Designed to run on one camp laptop over local Wi-Fi (`0.0.0.0:3000`); it is not hosted on the public internet and requires devices to stay on the same LAN/hotspot without Wi-Fi client isolation.
- **Offline fallback scope**: If the Node server is unreachable, pages switch to *Offline demo mode* using browser `localStorage`, which only syncs tabs within the same browser on one device.
- **Single shared staff PIN**: Staff authentication uses a single environment-variable PIN (`STAFF_PIN`) per server run rather than individual user accounts.
- **No external notifications**: There are no SMS, WhatsApp, or email alerts.
- **Speech synthesis variability**: Spoken announcements depend on the host OS/browser `speechSynthesis` voices.
