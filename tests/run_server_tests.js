"use strict";

const test = require("node:test");
const assert = require("node:assert/strict");
const fs = require("node:fs");
const os = require("node:os");
const path = require("node:path");
const { createApp } = require("../server/server");

const TEST_PORT = 3100;
const TEST_PIN = "2468";

function tempDbFile(tag) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), `hcq-${tag}-`));
  return { dir, dbPath: path.join(dir, "queue.db") };
}

function startServer(options) {
  const created = createApp(options);
  return new Promise((resolve, reject) => {
    const server = created.app.listen(options.port || 0, "127.0.0.1", () => {
      resolve({
        baseUrl: `http://127.0.0.1:${server.address().port}`,
        close: () =>
          new Promise((done) => {
            if (typeof server.closeAllConnections === "function") {
              server.closeAllConnections();
            }
            server.close(() => {
              created.close();
              done();
            });
          })
      });
    });
    server.on("error", reject);
  });
}

async function jsonReq(url, init) {
  const opts = Object.assign({}, init || {});
  opts.headers = Object.assign({ Connection: "close" }, opts.headers || {});
  const res = await fetch(url, opts);
  const text = await res.text();
  let body = null;
  try {
    body = text ? JSON.parse(text) : null;
  } catch (_) {
    body = text;
  }
  return { status: res.status, headers: res.headers, body };
}

test("Server API & SQLite concurrency suite (port 3100)", async (t) => {
  const { dir, dbPath } = tempDbFile("main");
  const srv = await startServer({
    port: TEST_PORT,
    dbPath,
    getStaffPin: () => TEST_PIN,
    rateLimitMax: 50
  });

  t.after(async () => {
    await srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  });

  await t.test("two simultaneous token requests get different numbers", async () => {
    const [r1, r2] = await Promise.all([
      jsonReq(`${srv.baseUrl}/api/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Patient One", phone: "9876543210", dept: "G", type: "walk-in" })
      }),
      jsonReq(`${srv.baseUrl}/api/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ name: "Patient Two", phone: "9876543211", dept: "G", type: "walk-in" })
      })
    ]);

    assert.equal(r1.status, 201);
    assert.equal(r2.status, 201);
    assert.notEqual(r1.body.token.code, r2.body.token.code);
    assert.deepEqual(
      [r1.body.token.code, r2.body.token.code].sort(),
      ["G-001", "G-002"]
    );
  });

  await t.test("priority ordering puts priority ahead of walk-in and appointment", async () => {
    const apptRes = await jsonReq(`${srv.baseUrl}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Appt Patient",
        phone: "9876543212",
        dept: "G",
        type: "appointment",
        slot: "23:55",
        priority: false
      })
    });
    assert.equal(apptRes.status, 201);
    assert.equal(apptRes.body.token.code, "G-003");

    const prioRes = await jsonReq(`${srv.baseUrl}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        name: "Priority Patient",
        phone: "9876543213",
        dept: "G",
        type: "walk-in",
        priority: true
      })
    });
    assert.equal(prioRes.status, 201);
    assert.equal(prioRes.body.token.code, "G-004");
    assert.equal(prioRes.body.position, 1);
    assert.equal(prioRes.body.estimatedWait, 0);

    const qRes = await jsonReq(`${srv.baseUrl}/api/queue/G`);
    assert.equal(qRes.status, 200);
    assert.deepEqual(
      qRes.body.waiting.map((tok) => tok.code),
      ["G-004", "G-001", "G-002", "G-003"]
    );
  });

  await t.test("call-next atomicity prevents calling two patients simultaneously", async () => {
    const [c1, c2] = await Promise.all([
      jsonReq(`${srv.baseUrl}/api/counters/G/next`, {
        method: "POST",
        headers: { "X-Staff-Pin": TEST_PIN }
      }),
      jsonReq(`${srv.baseUrl}/api/counters/G/next`, {
        method: "POST",
        headers: { "X-Staff-Pin": TEST_PIN }
      })
    ]);

    assert.equal(c1.status, 200);
    assert.equal(c2.status, 200);
    const winners = [c1.body.token, c2.body.token].filter(Boolean);
    const conflicts = [c1.body.alreadyServing, c2.body.alreadyServing].filter(Boolean);
    assert.equal(winners.length, 1);
    assert.equal(winners[0].code, "G-004");
    assert.equal(conflicts.length, 1);
  });

  await t.test("wrong PIN and missing PIN rejected", async () => {
    const endpoints = [
      { method: "POST", path: "/api/counters/G/next" },
      { method: "POST", path: "/api/counters/G/again" },
      { method: "POST", path: "/api/counters/G/done" },
      { method: "POST", path: "/api/counters/G/skip" },
      { method: "POST", path: "/api/admin/clear" },
      { method: "GET", path: "/api/staff/summary" },
      { method: "GET", path: "/api/staff/export.csv" }
    ];

    for (const ep of endpoints) {
      const noPin = await jsonReq(`${srv.baseUrl}${ep.path}`, { method: ep.method });
      assert.equal(noPin.status, 401, `${ep.path} without PIN should return 401`);

      const wrongPin = await jsonReq(`${srv.baseUrl}${ep.path}`, {
        method: ep.method,
        headers: { "X-Staff-Pin": "0000" }
      });
      assert.equal(wrongPin.status, 401, `${ep.path} with wrong PIN should return 401`);
    }
  });

  await t.test("invalid input rejected with clear 400 errors", async () => {
    const badCases = [
      { name: "A", dept: "G", type: "walk-in" },
      { name: "Valid Name", phone: "123", dept: "G", type: "walk-in" },
      { name: "Valid Name", dept: "Z", type: "walk-in" },
      { name: "Valid Name", dept: "G", type: "appointment", slot: "" },
      { name: "Valid Name", dept: "G", type: "telehealth" }
    ];

    for (const payload of badCases) {
      const res = await jsonReq(`${srv.baseUrl}/api/tokens`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload)
      });
      assert.equal(res.status, 400);
      assert.ok(res.body && typeof res.body.error === "string" && res.body.error.length > 0);
    }
  });

  await t.test("public board exposes no patient names or phone numbers", async () => {
    const boardRes = await jsonReq(`${srv.baseUrl}/api/board`);
    assert.equal(boardRes.status, 200);
    const raw = JSON.stringify(boardRes.body);
    for (const sensitive of ["Patient One", "Patient Two", "Appt Patient", "Priority Patient", "9876543210", "9876543213"]) {
      assert.equal(raw.includes(sensitive), false, `Board must not expose ${sensitive}`);
    }
  });

  await t.test("summary numbers are accurate and CSV has no phone numbers", async () => {
    // Finish G-004 as done, then call G-001 and mark no-show; G-002 & G-003 stay waiting.
    const againRes = await jsonReq(`${srv.baseUrl}/api/counters/G/again`, {
      method: "POST",
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    assert.equal(againRes.status, 200);
    assert.equal(againRes.body.token.code, "G-004");

    const doneRes = await jsonReq(`${srv.baseUrl}/api/counters/G/done`, {
      method: "POST",
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    assert.equal(doneRes.status, 200);
    assert.equal(doneRes.body.token.status, "done");

    await jsonReq(`${srv.baseUrl}/api/counters/G/next`, {
      method: "POST",
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    const skipRes = await jsonReq(`${srv.baseUrl}/api/counters/G/skip`, {
      method: "POST",
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    assert.equal(skipRes.status, 200);
    assert.equal(skipRes.body.token.status, "no-show");

    const sumRes = await jsonReq(`${srv.baseUrl}/api/staff/summary`, {
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    assert.equal(sumRes.status, 200);
    assert.equal(sumRes.body.totals.issued, 4);
    assert.equal(sumRes.body.totals.seen, 1);
    assert.equal(sumRes.body.totals.missed, 1);
    assert.equal(sumRes.body.totals.waiting, 2);
    assert.equal(typeof sumRes.body.totals.avgWaitMinutes, "number");
    assert.ok(sumRes.body.totals.avgWaitMinutes >= 0);

    const csvRes = await fetch(`${srv.baseUrl}/api/staff/export.csv`, {
      headers: { "X-Staff-Pin": TEST_PIN, Connection: "close" }
    });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get("content-type") || "", /text\/csv/i);
    const csvText = await csvRes.text();
    const lines = csvText.trim().split(/\r?\n/);
    assert.equal(lines[0], "token,service,visit_type,priority,issued_time,called_time,status");
    assert.equal(lines.length, 5); // header + 4 rows
    for (const phoneOrName of ["9876543210", "9876543211", "9876543212", "9876543213", "Patient One", "Priority Patient"]) {
      assert.equal(csvText.includes(phoneOrName), false, `CSV must not include ${phoneOrName}`);
    }
  });

  await t.test("clear works and resets token sequence", async () => {
    const clrRes = await jsonReq(`${srv.baseUrl}/api/admin/clear`, {
      method: "POST",
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    assert.equal(clrRes.status, 200);
    assert.equal(clrRes.body.ok, true);

    const sumRes = await jsonReq(`${srv.baseUrl}/api/staff/summary`, {
      headers: { "X-Staff-Pin": TEST_PIN }
    });
    assert.equal(sumRes.body.totals.issued, 0);

    const nextToken = await jsonReq(`${srv.baseUrl}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Fresh Patient", dept: "G", type: "walk-in" })
    });
    assert.equal(nextToken.status, 201);
    assert.equal(nextToken.body.token.code, "G-001");
  });
});

test("Server rejects staff actions when STAFF_PIN is unset and rate limits POST /api/tokens", async () => {
  const { dir, dbPath } = tempDbFile("pin-rate");
  const srv = await startServer({
    port: TEST_PORT + 2,
    dbPath,
    getStaffPin: () => "",
    rateLimitMax: 2,
    rateLimitWindowMs: 60000
  });

  try {
    const unconfigured = await jsonReq(`${srv.baseUrl}/api/staff/verify`, {
      method: "POST",
      headers: { "X-Staff-Pin": "1234" }
    });
    assert.equal(unconfigured.status, 503);
    assert.match(unconfigured.body.error, /STAFF_PIN is not configured/i);

    const ok1 = await jsonReq(`${srv.baseUrl}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Rate One", dept: "E", type: "walk-in" })
    });
    const ok2 = await jsonReq(`${srv.baseUrl}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Rate Two", dept: "E", type: "walk-in" })
    });
    const blocked = await jsonReq(`${srv.baseUrl}/api/tokens`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name: "Rate Three", dept: "E", type: "walk-in" })
    });
    assert.equal(ok1.status, 201);
    assert.equal(ok2.status, 201);
    assert.equal(blocked.status, 429);
  } finally {
    await srv.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
