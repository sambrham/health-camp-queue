# Running the System at a Health Camp

This guide explains how to run the **Digital Queue Management System for Health Camps** on a single laptop over local Wi-Fi so patient phones, staff counters, and a waiting-room TV display share one live queue—with no internet connection or online hosting required.

---

## 1. Prerequisites

- **Node.js v26.14.0+** (includes built-in `node:sqlite`, so no C++ build tools are needed)
- **npm 11+**
- A laptop and client devices (phones, tablets, or TV browser) connected to the **same Wi-Fi network** (or local hotspot).

---

## 2. Install Server Dependencies (One-Time Setup)

Open **PowerShell** inside the project folder (`C:\Projects\community project`) and install the server package:

```powershell
cd server
npm install
```

---

## 3. Set the Staff PIN and Start the Server

Choose a staff PIN (for example, `1234` or a 4–6 digit camp code) and start the server in PowerShell from the project folder:

```powershell
cd server
$env:STAFF_PIN = "1234"
npm start
```

> [!IMPORTANT]
> If `STAFF_PIN` is not set, the server will print a warning on startup and reject staff actions (`/next`, `/again`, `/done`, `/skip`, `/admin/clear`, summary, and CSV export) until you set `$env:STAFF_PIN` and restart.

When the server starts, it listens on `0.0.0.0:3000` and prints both URLs in PowerShell, for example:

```text
Health Camp Queue Server running:
  Local URL:   http://localhost:3000
  Network URL: http://192.168.1.42:3000
```

*(Optional)* To run on a different port, set `$env:PORT = "8080"` before `npm start`.

---

## 4. Allow Node.js Through Windows Firewall (Private Networks)

So phones and TVs on the same Wi-Fi can reach the laptop:

1. The first time you run `npm start`, Windows Defender Firewall usually shows a **Windows Security Alert** dialog for `Node.js JavaScript Runtime`.
2. Check **Private networks, such as my home or work network** (leave Public networks unchecked unless needed on a trusted camp router) and click **Allow access**.
3. **If you missed the prompt or phones still cannot connect**:
   - Open **Start → Windows Defender Firewall → Allow an app or feature through Windows Defender Firewall**.
   - Click **Change settings**, locate **Node.js JavaScript Runtime**, check the **Private** column, and click **OK**.
   - Make sure your Windows Wi-Fi profile is set to **Private** (open **Settings → Network & internet → Wi-Fi → [Your Network] → Network profile type → Private**).
   - Or add the rule from an Administrator PowerShell:
     ```powershell
     New-NetFirewallRule -DisplayName "Health Camp Queue Node Server" -Direction Inbound -Protocol TCP -LocalPort 3000 -Profile Private -Action Allow
     ```

---

## 5. Join From Devices at the Camp

1. **Staff Laptop (this computer)**:
   - Open `http://localhost:3000/staff.html` (or use the printed `Network URL`).
   - Enter the `STAFF_PIN` when prompted (stored only for the browser tab session).
2. **Waiting-Room TV / Monitor**:
   - Open `http://<LAPTOP-IP>:3000/display.html` (using the printed **Network URL**).
   - Click **Full screen** for TV viewing.
3. **Patient Phones / Reception Tablet**:
   - Connect the phone to the **same Wi-Fi** as the laptop.
   - Open `http://<LAPTOP-IP>:3000/token.html` (or `http://<LAPTOP-IP>:3000/` to choose a portal).

---

## 6. Camp Shutdown & Backup

- At the end of the camp, click **Export CSV** on `staff.html` to save a phone-number-free record of all tokens (`camp-queue-summary.csv`).
- Queue data is stored locally in `server/data/queue.db` (SQLite).
- Press `Ctrl + C` in PowerShell to stop the server cleanly.

---

## 7. Troubleshooting

- **Phones cannot load `http://<LAPTOP-IP>:3000` (connection timed out)**:
  - Confirm the laptop Wi-Fi network profile is **Private** (not Public) and Windows Firewall allows Node.js / port `3000` on Private networks.
  - Check that the phone is on the same Wi-Fi SSID (not cellular data or a guest Wi-Fi with **AP/Client Isolation** enabled—router guest networks often block device-to-device traffic).
  - Verify the IP address shown in the terminal matches your current Wi-Fi adapter (`ipconfig`).
- **Staff actions say `STAFF_PIN is not configured` or `Invalid staff PIN`**:
  - Stop the server (`Ctrl + C`), run `$env:STAFF_PIN = "1234"` in the **same** PowerShell window, and run `npm start` again.
  - Re-enter the matching PIN on `staff.html`.
- **Page shows `"Offline demo mode"`**:
  - The browser could not reach the Node server (server stopped, wrong URL, or opened via `file://`). Restart `npm start` and reload `http://<LAPTOP-IP>:3000/...`.
- **`EADDRINUSE: address already in use :::3000`**:
  - Another server is already using port `3000`. Close the other window or set `$env:PORT = "3001"` before `npm start`.
- **Stale page or script after an update**:
  - Do a hard refresh (`Ctrl + Shift + R` on desktop, or close and reopen the tab on mobile).
