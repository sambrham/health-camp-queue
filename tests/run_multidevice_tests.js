"use strict";

const assert = require("node:assert/strict");
const { spawn } = require("node:child_process");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../server/server");

const SERVER_PORT = 3100;
const CDP_PORT = 3101;
const STAFF_PIN = "2468";
const CHROME_PATH = "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";

function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function waitForCondition(fn, timeoutMs, label) {
  const deadline = Date.now() + timeoutMs;
  let lastErr = null;
  while (Date.now() < deadline) {
    try {
      const value = await fn();
      if (value) return value;
    } catch (err) {
      lastErr = err;
    }
    await sleep(100);
  }
  throw new Error(`Timed out waiting for: ${label}${lastErr ? " (" + lastErr.message + ")" : ""}`);
}

class CdpClient {
  constructor(wsUrl) {
    this.ws = new WebSocket(wsUrl);
    this.nextId = 1;
    this.pending = new Map();
  }

  connect() {
    return new Promise((resolve, reject) => {
      this.ws.addEventListener("open", resolve, { once: true });
      this.ws.addEventListener("error", reject, { once: true });
      this.ws.addEventListener("message", (event) => {
        const msg = JSON.parse(event.data);
        if (msg.id && this.pending.has(msg.id)) {
          const { res, rej } = this.pending.get(msg.id);
          this.pending.delete(msg.id);
          if (msg.error) rej(new Error(msg.error.message));
          else res(msg.result);
        }
      });
    });
  }

  send(method, params, sessionId) {
    const id = this.nextId++;
    const payload = { id, method, params: params || {} };
    if (sessionId) payload.sessionId = sessionId;
    return new Promise((res, rej) => {
      this.pending.set(id, { res, rej });
      this.ws.send(JSON.stringify(payload));
    });
  }

  async evalInSession(sessionId, expression) {
    const result = await this.send(
      "Runtime.evaluate",
      { expression, awaitPromise: true, returnByValue: true },
      sessionId
    );
    if (result.exceptionDetails) {
      throw new Error(result.exceptionDetails.text || "Evaluation exception");
    }
    return result.result ? result.result.value : undefined;
  }

  close() {
    try {
      this.ws.close();
    } catch (_) {}
  }
}

async function main() {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "hcq-multidevice-"));
  const dbPath = path.join(tempRoot, "queue.db");
  const chromeProfile = path.join(tempRoot, "chrome-profile");
  const baseUrl = `http://127.0.0.1:${SERVER_PORT}`;

  const created = createApp({
    dbPath,
    getStaffPin: () => STAFF_PIN
  });

  const httpServer = await new Promise((resolve, reject) => {
    const srv = created.app.listen(SERVER_PORT, "127.0.0.1", () => resolve(srv));
    srv.on("error", reject);
  });

  const chromeProc = spawn(
    CHROME_PATH,
    [
      "--headless=new",
      "--disable-gpu",
      `--remote-debugging-port=${CDP_PORT}`,
      `--user-data-dir=${chromeProfile}`,
      "about:blank"
    ],
    { stdio: "ignore" }
  );

  let cdp = null;
  const logs = [];
  function pass(msg) {
    logs.push(`PASS: ${msg}`);
  }

  try {
    const versionInfo = await waitForCondition(async () => {
      const r = await fetch(`http://127.0.0.1:${CDP_PORT}/json/version`);
      return r.ok ? r.json() : null;
    }, 10000, "Chrome DevTools endpoint");

    cdp = new CdpClient(versionInfo.webSocketDebuggerUrl);
    await cdp.connect();

    async function openIsolatedPage(pageUrl) {
      const { browserContextId } = await cdp.send("Target.createBrowserContext");
      const { targetId } = await cdp.send("Target.createTarget", {
        url: pageUrl,
        browserContextId
      });
      const { sessionId } = await cdp.send("Target.attachToTarget", {
        targetId,
        flatten: true
      });
      await cdp.send("Runtime.enable", {}, sessionId);
      await waitForCondition(
        () => cdp.evalInSession(sessionId, "document.readyState === 'complete' && Boolean(window.HCQueue)"),
        10000,
        `load ${pageUrl}`
      );
      return { browserContextId, targetId, sessionId };
    }

    // 3 isolated browser contexts (separate localStorage/sessionStorage/cookies)
    const tokenCtx = await openIsolatedPage(`${baseUrl}/token.html`);
    const staffCtx = await openIsolatedPage(`${baseUrl}/staff.html`);
    const displayCtx = await openIsolatedPage(`${baseUrl}/display.html`);

    await waitForCondition(async () => {
      const s1 = await cdp.evalInSession(tokenCtx.sessionId, "document.getElementById('connection-status').textContent");
      const s2 = await cdp.evalInSession(staffCtx.sessionId, "document.getElementById('connection-status').textContent");
      const s3 = await cdp.evalInSession(displayCtx.sessionId, "document.getElementById('connection-status').textContent");
      return s1 === "Live synced" && s2 === "Live synced" && s3 === "Live synced";
    }, 8000, "All 3 isolated devices connected via SSE");
    pass("All 3 isolated browser contexts connected in 'Live synced' SSE mode");

    // Unlock staff.html with STAFF_PIN in Context 2
    await cdp.evalInSession(staffCtx.sessionId, `
      (function () {
        var input = document.getElementById("staff-pin-input");
        input.value = "${STAFF_PIN}";
        document.getElementById("staff-pin-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      })();
    `);
    await waitForCondition(
      () => cdp.evalInSession(staffCtx.sessionId, "document.getElementById('staff-pin-panel').hidden === true"),
      5000,
      "staff.html unlocked with PIN"
    );
    pass("Staff counter unlocked with session PIN in isolated context 2");

    // Issue token on token.html in Context 1
    await cdp.evalInSession(tokenCtx.sessionId, `
      (function () {
        document.getElementById("patient-name").value = "CrossDevice Patient";
        document.getElementById("patient-phone").value = "9123456789";
        document.getElementById("service-dept").value = "G";
        document.getElementById("priority-flag").checked = true;
        document.getElementById("token-form").dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
      })();
    `);

    await waitForCondition(
      () => cdp.evalInSession(tokenCtx.sessionId, "document.getElementById('ticket-code').textContent === 'G-001'"),
      5000,
      "token.html displays G-001"
    );
    pass("Context 1 (token.html) issued G-001");

    // Verify Context 2 (staff.html) and Context 3 (display.html) update via SSE without reload
    await waitForCondition(
      () => cdp.evalInSession(staffCtx.sessionId, "document.getElementById('waiting-list').textContent.indexOf('G-001') !== -1"),
      6000,
      "staff.html receives G-001 via SSE"
    );
    pass("Context 2 (staff.html) received G-001 via SSE without reload");

    await waitForCondition(
      () => cdp.evalInSession(displayCtx.sessionId, "document.querySelector('[data-dept=\"G\"] .display-next-list').textContent.indexOf('G-001') !== -1"),
      6000,
      "display.html receives G-001 Next up via SSE"
    );
    const displayHasName = await cdp.evalInSession(displayCtx.sessionId, "document.body.textContent.indexOf('CrossDevice Patient') !== -1");
    assert.equal(displayHasName, false, "display.html must not expose patient name");
    pass("Context 3 (display.html) received G-001 via SSE with patient name hidden");

    // Call next from Context 2 (staff.html) -> verify Context 3 (display.html) and Context 1 (token.html) update via SSE
    await cdp.evalInSession(staffCtx.sessionId, "document.getElementById('btn-call-next').click()");

    await waitForCondition(
      () => cdp.evalInSession(displayCtx.sessionId, "document.querySelector('[data-dept=\"G\"] .display-card__serving').textContent === 'G-001'"),
      6000,
      "display.html Now serving G-001 via SSE"
    );
    pass("Context 3 (display.html) updated Now serving to G-001 via SSE");

    await waitForCondition(
      () => cdp.evalInSession(tokenCtx.sessionId, "document.getElementById('ticket-status').textContent === 'Your turn'"),
      6000,
      "token.html ticket updates to Your turn via SSE"
    );
    pass("Context 1 (token.html) updated ticket card to 'Your turn' via SSE");

    // Mark done from Context 2 -> verify display.html returns to Counter is free and token.html shows Done
    await cdp.evalInSession(staffCtx.sessionId, "document.getElementById('btn-mark-done').click()");

    await waitForCondition(
      () => cdp.evalInSession(displayCtx.sessionId, "document.querySelector('[data-dept=\"G\"] .display-card__serving').textContent === 'Counter is free'"),
      6000,
      "display.html returns to Counter is free"
    );
    await waitForCondition(
      () => cdp.evalInSession(tokenCtx.sessionId, "document.getElementById('ticket-status').textContent === 'Done'"),
      6000,
      "token.html updates to Done"
    );
    pass("Mark done synchronized across all 3 isolated browser contexts");

    console.log(`ALL TESTS PASSED (${logs.length} assertions)`);
    logs.forEach((line) => console.log(line));
  } finally {
    if (cdp) cdp.close();
    try {
      chromeProc.kill();
    } catch (_) {}
    if (typeof httpServer.closeAllConnections === "function") {
      httpServer.closeAllConnections();
    }
    await new Promise((done) => httpServer.close(() => {
      created.close();
      done();
    }));
    await sleep(300);
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
}

main().catch((err) => {
  console.error("MULTI-DEVICE TEST FAILURE:", err);
  process.exit(1);
});
