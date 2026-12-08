# 2-Minute Live Demo Script

## Before You Start (30-Second Prep)
1. Start the server in PowerShell on the staff laptop:
   ```powershell
   cd "C:\Projects\community project\server"
   $env:STAFF_PIN = "1234"
   npm start
   ```
2. Note the printed **Network URL** (e.g., `http://192.168.1.42:3000`).
3. Open three views beforehand:
   - **Staff Laptop**: `http://localhost:3000/staff.html` (leave locked on the PIN prompt or unlocked—demoing the PIN prompt takes 5 seconds).
   - **TV / Second Monitor (or side window)**: `http://localhost:3000/display.html` (or Network URL on a second screen).
   - **Phone (on the same Wi-Fi)**: `http://<LAPTOP-IP>:3000/token.html` (start on `index.html` if you want to show the landing page first).
4. Make sure the queue starts empty (click **Clear all tokens** on `staff.html` before presenting if needed).

---

## Step-by-Step Script (2 Minutes Total)

### 0:00 – 0:20 | Introduction & Home Portal (`index.html`)
- **Action**: Show `index.html` briefly on the laptop or phone, point to the three portal cards and *How it works* strip, and click **Large Text** once.
- **What to say**:
  > "Community health camps often juggle walk-ins, appointments, and elderly or urgent patients using paper slips, which causes crowding and confusion. Our **Digital Queue Management System** runs on a single laptop over local Wi-Fi—phones, the staff desk, and a waiting-area TV all share one live SQLite queue with no internet needed. Every screen is keyboard-accessible and includes a **Large Text** mode for readability."

### 0:20 – 0:50 | Patient Check-In on Phone (`token.html`)
- **Action**:
  1. On the **phone** (`token.html`), enter `Ramesh` (walk-in, service `General medicine (G)`, leave priority unchecked) and tap **Get Token** → receives **`G-001`**.
  2. Immediately enter `Meera` (`General medicine (G)`), check **"Senior citizen, pregnant, or needs urgent care"**, and tap **Get Token** → receives **`G-002`**.
  3. Point to the ticket card showing **`#1 of 2 waiting`** and **`0 min (next up)`**.
- **What to say**:
  > "On a patient's phone—or at a reception desk—we issue a walk-in token for Ramesh, who gets `G-001`. Next, Meera checks the priority box for senior, pregnant, or urgent care and gets `G-002`. Even though she registered second, the server places her at **#1 in line** with **0 min** estimated wait. Patients can also look up their status anytime with shorthand like `g2` or print a clean ticket."

### 0:50 – 1:10 | Waiting-Area TV Display (`display.html`)
- **Action**: Point to the **Display Board** (`display.html`). Point out the **`Live synced`** pill, `"Counter is free"`, `"Next up"` showing **`G-002`** ahead of **`G-001`**, and `"2 waiting"`. Click **Full screen** briefly if appropriate.
- **What to say**:
  > "Without anyone refreshing the TV screen, the waiting-area display board updated automatically via Server-Sent Events. Notice that **`G-002`** is queued ahead of **`G-001`**, and for patient privacy, **only token numbers and service names appear on the public board—never patient names or phone numbers**."

### 1:10 – 1:40 | Staff Counter Flow Across All 3 Devices (`staff.html`)
- **Action**:
  1. On the **staff laptop** (`staff.html`), enter the `STAFF_PIN` (`1234`) and click **Unlock Counter**.
  2. Click **Call next** → **`G-002`** moves to **Now serving**. Point to the **TV** pulsing **`G-002`** and the **phone** ticket card switching live to **`Your turn`**.
  3. Click **Call again** (speakers announce *"Token G 2, please come to the General medicine counter"*).
  4. Click **Mark done** → **TV** returns to **`Counter is free`** and **phone** updates to **`Done`**.
- **What to say**:
  > "Staff actions are protected by a session PIN set via `STAFF_PIN`, so patients cannot operate the counter from their phones. When I click **Call next**, an atomic SQLite transaction picks `G-002`, the TV highlights it immediately, and Meera's phone flips to **Your turn**. **Call again** reads the token aloud via browser speech synthesis. Once the consultation finishes, **Mark done** clears the counter and marks the ticket **Done**."

### 1:40 – 2:00 | Camp Summary, CSV Export & Closing (`staff.html`)
- **Action**: Scroll down to **Camp summary** on `staff.html` showing `Issued`, `Seen`, `Waiting`, and real-timestamp `Avg wait`, then point to **Export CSV**.
- **What to say**:
  > "At the bottom of the staff console, organizers see a live **Camp summary** with average wait times calculated from real `called_at` timestamps, and can download a CSV report with **no phone numbers**. Finally, if the server is ever unavailable for a standalone demo, `queue.js` automatically falls back to browser `localStorage` in *Offline demo mode*. Thank you!"
