# Deployment Guide — GitHub Pages & Netlify

This project is plain static HTML, CSS, and JavaScript with no build step, so it deploys directly from the repository root folder to **GitHub Pages** or **Netlify**.

---

## 1. Initialize Git and Push to GitHub

Run these commands from inside `c:\Users\SAMBRHAM\Desktop\community project`:

1. **Initialize the local Git repository and set the default branch to `main`:**
   ```powershell
   git init -b main
   ```
   *(If your Git version does not support `-b main`, run `git init` followed by `git branch -M main`.)*

2. **Check what will be committed (verify `.gitignore` excludes logs/temp files):**
   ```powershell
   git status
   ```

3. **Stage all project files and create the first commit:**
   ```powershell
   git add .
   git commit -m "Initial commit: Digital Queue Management System for Health Camps"
   ```

4. **Create an empty repository on GitHub:**
   - Sign in at https://github.com and click **New repository**.
   - Enter a repository name (for example, `health-camp-queue`).
   - Keep it **Public** (required for free GitHub Pages on standard personal accounts).
   - **Do not** check *"Add a README file"*, *".gitignore"*, or *"Choose a license"* (this folder already contains them).
   - Click **Create repository** and copy your HTTPS repository URL (`[GITHUB URL]`, e.g. `https://github.com/[GITHUB USERNAME]/[REPO NAME].git`).

5. **Add the GitHub remote and push to `main`:**
   ```powershell
   git remote add origin [GITHUB URL]
   git push -u origin main
   ```

---

## 2. Deploy with GitHub Pages

1. Open your repository on GitHub and click **Settings**.
2. In the left sidebar, click **Pages** (under *Code and automation*).
3. Under **Build and deployment**:
   - **Source**: Select **Deploy from a branch**.
   - **Branch**: Select **`main`** and folder **`/ (root)`**, then click **Save**.
4. Wait 1–2 minutes for the GitHub Pages workflow to finish building and publishing. Refresh the **Pages** settings screen to see your live URL.

### Resulting GitHub Pages URL Format
- Project site (hosted from a subfolder):
  ```text
  https://[GITHUB USERNAME].github.io/[REPO NAME]/
  ```
- Because all links, scripts, stylesheets, and `favicon.svg` in this project use relative paths, the app works identically from both root URLs and `/[REPO NAME]/` subfolder URLs.

---

## 3. Backup Option: Deploy with Netlify (Drag-and-Drop)

If you want an instant preview or backup host without waiting for GitHub Pages:

1. Sign in to https://app.netlify.com.
2. Open the **Sites** tab (or go directly to https://app.netlify.com/drop).
3. Drag and drop the entire `community project` folder onto the Netlify drop zone.
4. Wait a few seconds for Netlify to upload and publish the static files; it will assign a live `https://...netlify.app` URL (which you can rename under **Site configuration → Change site name**).
5. Note: Netlify serves from the site root (`/`), where relative paths and `404.html` work out of the box.

---

## 4. Post-Deploy Verification Checklist

After your site is live at `[LIVE DEMO URL]`:

1. **Open the live URL**: Visit `[LIVE DEMO URL]` (`index.html`) and verify the header, three portal cards, *How it works* strip, and browser tab favicon load with no console/404 errors.
2. **Issue a token**: Click **Get a token** (`token.html`), enter a test patient name, choose a service (e.g., `General medicine`), and submit to receive a token (e.g., `G-001`).
3. **Call it from the staff counter**: Open `staff.html` in the **same browser**, verify `G-001` appears in the waiting list automatically, and click **Call next**.
4. **Check the display board in a second tab**: Open `display.html` in a second tab of the **same browser** (before or after calling), and verify `G-001` appears under **Now serving** without reloading and with no patient name shown.
5. **Verify 404 handling**: Visit `[LIVE DEMO URL]/does-not-exist` and confirm `404.html` loads with a working **Back to Home** link.

---

## 5. Troubleshooting

- **404 on pages or repository site shows README instead of the app**:
  - Make sure `index.html` is at the **root** of the `main` branch (not nested inside another subfolder) and that **Settings → Pages** is set to branch **`main`** and folder **`/ (root)`**.
  - On GitHub Pages, filenames are case-sensitive (`index.html`, `token.html`, `staff.html`, `display.html`, `404.html`). Verify exact lowercase filenames.
- **Wrong paths (broken CSS/JS or links going to `https://username.github.io/style.css` instead of `/[REPO NAME]/style.css`)**:
  - Never start links or script `src` values with a leading slash (`/`). Keep all references relative (`style.css`, `queue.js`, `index.html`, `favicon.svg`).
- **Stale cache after pushing updates**:
  - GitHub Pages and browsers cache static CSS/JS files briefly. Perform a hard reload (`Ctrl + Shift + R` on Windows, `Cmd + Shift + R` on macOS) or open an incognito/private window to confirm the latest commit is live.
- **Display board or staff page does not sync across tabs**:
  - Confirm all open tabs use the **exact same origin** (`https://...` and same host) in the **same browser profile**. Separate devices or incognito + normal windows do not share `localStorage`.

