# Digital Queue Management System for Health Camps

**Live demo:** `[LIVE DEMO URL]`

A lightweight, accessible, browser-based queue management application built in plain HTML, CSS, and JavaScript for community health camps. It supports patient token generation (walk-in, appointment, and priority), staff counter calling and queue management, and a privacy-preserving waiting-area display board—all synchronized across open browser tabs via `localStorage` and the browser `storage` event.

## What It Does
- **Patient check-in & lookup (`token.html`)**: Patients register for one of four clinic services (`G` General medicine, `E` Eye check, `D` Dental, `P` Child health), choose walk-in or scheduled appointment, flag priority need (*Senior citizen, pregnant, or needs urgent care*), view estimated wait times, look up existing tokens (`G-004`, `g4`, or `G 4`), and print a clean ticket.
- **Staff counter console (`staff.html`)**: Staff select a service counter, view the active token and priority-ordered waiting list, call the next patient, repeat spoken announcements via `speechSynthesis`, mark visits as done or no-show (with confirmation), monitor per-service stats, and clear all tokens when a camp ends.
- **Waiting-area display board (`display.html`)**: Displays `"Now serving"` and the next 3 waiting token numbers per service in large high-contrast typography (light and dark system themes), highlights newly called tokens, supports full-screen TV display, and hides all patient names and phone numbers.

## Tech Stack
- **Markup**: Semantic HTML5 (`index.html`, `token.html`, `staff.html`, `display.html`, `404.html`)
- **Styling**: Plain CSS3 (`style.css`) with CSS Grid/Flexbox, CSS custom properties, `@media print`, `@media (prefers-color-scheme: dark)`, and `@media (prefers-reduced-motion: reduce)`
- **Logic**: Vanilla JavaScript (`queue.js`, `app.js`, `token.js`, `staff.js`, `display.js`) with zero frameworks or build steps
- **Browser APIs**: `localStorage` (`"hcq.v1"`), `storage` event cross-tab sync, `window.speechSynthesis`, `window.print()`, and Fullscreen API
- **Automated Testing**: PowerShell `HttpListener` + headless Google Chrome (`tests/`)

## How to Run Locally
Serve the project folder over a local HTTP server so all pages share the same `localStorage` origin and cross-tab `storage` events work reliably:

### Option 1: Built-in PowerShell HTTP Server (Windows)
Run from the project folder in PowerShell:
```powershell
$listener = New-Object System.Net.HttpListener
$listener.Prefixes.Add("http://localhost:8080/")
$listener.Start()
Write-Host "Serving at http://localhost:8080/index.html (Ctrl+C to stop)"
$mime = @{ ".html"="text/html; charset=utf-8"; ".css"="text/css; charset=utf-8"; ".js"="application/javascript; charset=utf-8"; ".svg"="image/svg+xml" }
while ($listener.IsListening) {
  $ctx = $listener.GetContext()
  $rel = $ctx.Request.Url.AbsolutePath.TrimStart("/")
  if (-not $rel) { $rel = "index.html" }
  $file = Join-Path (Get-Location) $rel
  if (Test-Path $file -PathType Leaf) {
    $ext = [System.IO.Path]::GetExtension($file).ToLowerInvariant()
    $ctx.Response.ContentType = if ($mime.ContainsKey($ext)) { $mime[$ext] } else { "application/octet-stream" }
    $bytes = [System.IO.File]::ReadAllBytes($file)
    $ctx.Response.OutputStream.Write($bytes, 0, $bytes.Length)
  } else { $ctx.Response.StatusCode = 404 }
  $ctx.Response.Close()
}
```
Then open `http://localhost:8080/index.html` in your browser.

### Option 2: Python or Node (if installed)
```bash
python -m http.server 8080
# or
npx serve . -l 8080
```
Open `http://localhost:8080/index.html`, then open `token.html`, `staff.html`, and `display.html` in separate tabs or windows of the same browser.

## Running Automated Tests
Headless Google Chrome test suites live in [tests/](file:///c:/Users/SAMBRHAM/Desktop/community%20project/tests/):
```powershell
powershell -ExecutionPolicy Bypass -File "tests\run_all_tests.ps1"
```
Individual suites: `run_token_tests.ps1`, `run_staff_tests.ps1`, `run_display_tests.ps1`, and `run_e2e_tests.ps1`.

## Folder Structure
```text
.
├── index.html              # Entry point: home portal and "How it works" overview
├── token.html              # Patient token issuance, lookup, and printable ticket
├── staff.html              # Staff counter console
├── display.html            # Waiting-area live TV display board
├── 404.html                # Custom static Not Found page linking back to index.html
├── favicon.svg             # Medical cross vector favicon
├── queue.js                # Shared HCQueue data module (localStorage key: "hcq.v1")
├── app.js                  # Shared UI helpers (large-text toggle, card keyboard nav)
├── token.js                # Patient form validation, token lookup, and live ticket updates
├── staff.js                # Staff console actions, speech call-out, stats, and dialogs
├── display.js              # Display board rendering, clock, fullscreen, and pulse alerts
├── style.css               # Shared responsive, high-contrast, light/dark, and print styles
├── README.md               # Project overview, local setup, and limitations
├── DEPLOYMENT.md           # Step-by-step GitHub Pages & Netlify deployment guide
├── LICENSE                 # MIT License
├── .gitignore              # Git ignore rules for Windows, VS Code, logs, and test outputs
├── docs/
│   ├── ARCHITECTURE.md     # System diagrams, data model, ordering rules, and HCQueue API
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
    └── run_all_tests.ps1
```

## The Four Screens
1. **Home ([index.html](file:///c:/Users/SAMBRHAM/Desktop/community%20project/index.html))**: Entry cards to Patient Check-In, Staff Counter, and Display Board, plus the 4-step *How it works* strip.
2. **Get a Token ([token.html](file:///c:/Users/SAMBRHAM/Desktop/community%20project/token.html))**: Walk-in/appointment registration, priority flag, live token lookup (`G-004` / `g4` / `G 4`), estimated wait, and ticket printing.
3. **Staff Counter ([staff.html](file:///c:/Users/SAMBRHAM/Desktop/community%20project/staff.html))**: Service switcher, *Now serving* panel, **Call next / Call again / Mark done / No show** actions, priority-sorted waiting list, stats, and **Clear all tokens**.
4. **Display Board ([display.html](file:///c:/Users/SAMBRHAM/Desktop/community%20project/display.html))**: 4-service live grid with large token numbers, next 3 tokens, header clock/last-updated timestamps, full-screen mode, and token-only privacy.

## Known Limitations
- **Browser-only storage**: Queue state is saved in `localStorage` (`"hcq.v1"`), so clearing browser data removes all tokens and there is no server backup.
- **Same-computer / same-browser use**: Cross-tab updates rely on the browser's `storage` event, which only synchronizes tabs/windows within the same browser profile and origin on a single computer. Separate physical devices (e.g., an external reception tablet and a waiting-room TV on another machine) will not sync without a backend server.
- **No external notifications**: There are no SMS, WhatsApp, or email alerts.
- **Speech synthesis variability**: Spoken announcements depend on the host OS/browser `speechSynthesis` voices.
