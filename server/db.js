"use strict";

const fs = require("node:fs");
const path = require("node:path");
const { DatabaseSync } = require("node:sqlite");

const SERVICES = Object.freeze({
  G: Object.freeze({ code: "G", name: "General medicine", avgMinutes: 8 }),
  E: Object.freeze({ code: "E", name: "Eye check", avgMinutes: 6 }),
  D: Object.freeze({ code: "D", name: "Dental", avgMinutes: 10 }),
  P: Object.freeze({ code: "P", name: "Child health", avgMinutes: 7 })
});

const DEPT_CODES = Object.freeze(Object.keys(SERVICES));

function normalizeDept(dept) {
  const code = typeof dept === "string" ? dept.trim().toUpperCase() : "";
  if (!Object.prototype.hasOwnProperty.call(SERVICES, code)) {
    const err = new Error(`Invalid service "${dept}". Expected one of: ${DEPT_CODES.join(", ")}.`);
    err.statusCode = 400;
    err.field = "dept";
    throw err;
  }
  return code;
}

function normalizeTokenCode(raw) {
  if (typeof raw !== "string") {
    return null;
  }
  const match = /^\s*([GEDP])\s*[-\s]*0*(\d{1,4})\s*$/i.exec(raw);
  if (!match) {
    return null;
  }
  const num = Number(match[2]);
  if (!Number.isFinite(num) || num < 1) {
    return null;
  }
  const dept = match[1].toUpperCase();
  const padded = num < 1000 ? String(num).padStart(3, "0") : String(num);
  return `${dept}-${padded}`;
}

function parseReadyAt(type, slot, nowMs) {
  if (type === "walk-in") {
    return nowMs;
  }
  if (typeof slot === "number" && Number.isFinite(slot)) {
    return slot;
  }
  if (typeof slot === "string") {
    const trimmed = slot.trim();
    const timeMatch = /^(\d{1,2}):(\d{2})(?::(\d{2}))?$/.exec(trimmed);
    if (timeMatch) {
      const hours = Number(timeMatch[1]);
      const minutes = Number(timeMatch[2]);
      const seconds = timeMatch[3] ? Number(timeMatch[3]) : 0;
      if (hours <= 23 && minutes <= 59 && seconds <= 59) {
        const d = new Date(nowMs);
        d.setHours(hours, minutes, seconds, 0);
        return d.getTime();
      }
    }
    const parsed = Date.parse(trimmed);
    if (Number.isFinite(parsed)) {
      return parsed;
    }
  }
  const err = new Error("Appointments require a valid time (for example, 14:30).");
  err.statusCode = 400;
  err.field = "slot";
  throw err;
}

function validateTokenInput(body) {
  const input = body && typeof body === "object" ? body : {};

  const name = typeof input.name === "string" ? input.name.trim() : "";
  if (name.length < 2 || name.length > 80) {
    const err = new Error("Patient name must be between 2 and 80 characters.");
    err.statusCode = 400;
    err.field = "name";
    throw err;
  }

  const phone = input.phone === undefined || input.phone === null ? "" : String(input.phone).trim();
  if (phone) {
    const digits = phone.replace(/\D/g, "");
    if (!/^[+\d\s()-]+$/.test(phone) || digits.length < 7 || digits.length > 15) {
      const err = new Error("Phone number must contain 7 to 15 digits.");
      err.statusCode = 400;
      err.field = "phone";
      throw err;
    }
  }

  const dept = normalizeDept(input.dept);

  let type = "walk-in";
  if (input.type !== undefined && input.type !== null && input.type !== "") {
    type = String(input.type).trim().toLowerCase();
  }
  if (type !== "walk-in" && type !== "appointment") {
    const err = new Error('Visit type must be "walk-in" or "appointment".');
    err.statusCode = 400;
    err.field = "type";
    throw err;
  }

  const now = Date.now();
  const readyAt = parseReadyAt(type, input.slot, now);
  const slot = type === "appointment" ? String(input.slot).trim() : null;
  const priority = Boolean(input.priority);

  return { name, phone, dept, type, slot, readyAt, priority, now };
}

function rowToToken(row) {
  if (!row) {
    return null;
  }
  return {
    code: row.code,
    seq: row.seq,
    dept: row.dept,
    name: row.name,
    phone: row.phone || "",
    type: row.type,
    slot: row.slot !== undefined ? row.slot : null,
    readyAt: row.ready_at,
    priority: Boolean(row.priority),
    status: row.status,
    createdAt: row.created_at,
    calledAt: row.called_at !== undefined ? row.called_at : null,
    completedAt: row.completed_at !== undefined ? row.completed_at : null
  };
}

function csvCell(value) {
  const str = value === undefined || value === null ? "" : String(value);
  if (/[",\r\n]/.test(str)) {
    return `"${str.replace(/"/g, '""')}"`;
  }
  return str;
}

function createQueueStore(dbPath) {
  const resolvedPath = dbPath || path.join(__dirname, "data", "queue.db");
  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });

  const db = new DatabaseSync(resolvedPath);
  db.exec(`
    PRAGMA journal_mode = WAL;
    PRAGMA busy_timeout = 5000;

    CREATE TABLE IF NOT EXISTS counters (
      dept TEXT PRIMARY KEY,
      next_seq INTEGER NOT NULL DEFAULT 0
    );

    CREATE TABLE IF NOT EXISTS tokens (
      code TEXT PRIMARY KEY,
      seq INTEGER NOT NULL,
      dept TEXT NOT NULL CHECK(dept IN ('G', 'E', 'D', 'P')),
      name TEXT NOT NULL,
      phone TEXT NOT NULL DEFAULT '',
      type TEXT NOT NULL CHECK(type IN ('walk-in', 'appointment')),
      slot TEXT,
      ready_at INTEGER NOT NULL,
      priority INTEGER NOT NULL DEFAULT 0,
      status TEXT NOT NULL CHECK(status IN ('waiting', 'serving', 'done', 'no-show')),
      created_at INTEGER NOT NULL,
      called_at INTEGER,
      completed_at INTEGER
    );

    CREATE INDEX IF NOT EXISTS idx_tokens_dept_status_order
      ON tokens(dept, status, priority DESC, ready_at ASC, created_at ASC, seq ASC);
  `);

  const seedCounterStmt = db.prepare("INSERT OR IGNORE INTO counters (dept, next_seq) VALUES (?, 0)");
  DEPT_CODES.forEach((d) => seedCounterStmt.run(d));

  const stmtGetCounter = db.prepare("SELECT next_seq FROM counters WHERE dept = ?");
  const stmtSetCounter = db.prepare("UPDATE counters SET next_seq = ? WHERE dept = ?");
  const stmtInsertToken = db.prepare(`
    INSERT INTO tokens (
      code, seq, dept, name, phone, type, slot, ready_at, priority, status, created_at, called_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, 'waiting', ?, NULL, NULL)
  `);
  const stmtGetByCode = db.prepare("SELECT * FROM tokens WHERE code = ?");
  const stmtWaitingByDept = db.prepare(`
    SELECT * FROM tokens
    WHERE dept = ? AND status = 'waiting'
    ORDER BY priority DESC, ready_at ASC, created_at ASC, seq ASC
  `);
  const stmtAllWaiting = db.prepare(`
    SELECT * FROM tokens
    WHERE status = 'waiting'
    ORDER BY priority DESC, ready_at ASC, created_at ASC, seq ASC
  `);
  const stmtServingByDept = db.prepare("SELECT * FROM tokens WHERE dept = ? AND status = 'serving' LIMIT 1");
  const stmtAllServing = db.prepare("SELECT * FROM tokens WHERE status = 'serving' ORDER BY dept ASC");
  const stmtNextCandidate = db.prepare(`
    SELECT code FROM tokens
    WHERE dept = ? AND status = 'waiting'
    ORDER BY priority DESC, ready_at ASC, created_at ASC, seq ASC
    LIMIT 1
  `);
  const stmtMarkServing = db.prepare("UPDATE tokens SET status = 'serving', called_at = ? WHERE code = ?");
  const stmtFinishServing = db.prepare("UPDATE tokens SET status = ?, completed_at = ? WHERE code = ?");
  const stmtStatsByDept = db.prepare(`
    SELECT
      SUM(CASE WHEN status = 'waiting' THEN 1 ELSE 0 END) AS waiting,
      SUM(CASE WHEN status = 'done' THEN 1 ELSE 0 END) AS seen,
      SUM(CASE WHEN status = 'no-show' THEN 1 ELSE 0 END) AS missed
    FROM tokens
    WHERE dept = ?
  `);
  const stmtSummaryAll = db.prepare("SELECT * FROM tokens ORDER BY created_at ASC, seq ASC");
  const stmtClearTokens = db.prepare("DELETE FROM tokens");
  const stmtResetCounters = db.prepare("UPDATE counters SET next_seq = 0");

  function withTransaction(fn) {
    db.exec("BEGIN IMMEDIATE");
    try {
      const result = fn();
      db.exec("COMMIT");
      return result;
    } catch (err) {
      try {
        db.exec("ROLLBACK");
      } catch (_) {
        // Ignore rollback errors if connection is already outside transaction.
      }
      throw err;
    }
  }

  function computePositionAndWait(token) {
    if (!token || token.status !== "waiting") {
      return { position: null, waitingCount: 0, estimatedWait: 0 };
    }
    const waiting = stmtWaitingByDept.all(token.dept).map(rowToToken);
    const idx = waiting.findIndex((t) => t.code === token.code);
    const activeOffset = stmtServingByDept.get(token.dept) ? 1 : 0;
    const estimatedWait = idx >= 0 ? (idx + activeOffset) * SERVICES[token.dept].avgMinutes : 0;
    return {
      position: idx >= 0 ? idx + 1 : null,
      waitingCount: waiting.length,
      estimatedWait
    };
  }

  function issueToken(body) {
    const validated = validateTokenInput(body);
    return withTransaction(() => {
      const counterRow = stmtGetCounter.get(validated.dept);
      const nextSeq = (counterRow ? Number(counterRow.next_seq) : 0) + 1;
      stmtSetCounter.run(nextSeq, validated.dept);

      const padded = nextSeq < 1000 ? String(nextSeq).padStart(3, "0") : String(nextSeq);
      const code = `${validated.dept}-${padded}`;

      stmtInsertToken.run(
        code,
        nextSeq,
        validated.dept,
        validated.name,
        validated.phone,
        validated.type,
        validated.slot,
        validated.readyAt,
        validated.priority ? 1 : 0,
        validated.now
      );

      const token = rowToToken(stmtGetByCode.get(code));
      const meta = computePositionAndWait(token);
      return { token, ...meta };
    });
  }

  function getTokenDetails(rawCode) {
    const normalized = normalizeTokenCode(rawCode);
    if (!normalized) {
      return null;
    }
    const token = rowToToken(stmtGetByCode.get(normalized));
    if (!token) {
      return null;
    }
    const meta = computePositionAndWait(token);
    return { token, ...meta };
  }

  function getQueue(dept) {
    const code = normalizeDept(dept);
    const serving = rowToToken(stmtServingByDept.get(code));
    const waiting = stmtWaitingByDept.all(code).map(rowToToken);
    const counts = stmtStatsByDept.get(code) || {};
    return {
      dept: code,
      service: SERVICES[code],
      serving,
      waiting,
      stats: {
        waiting: Number(counts.waiting) || 0,
        seen: Number(counts.seen) || 0,
        missed: Number(counts.missed) || 0
      }
    };
  }

  function getAllWaiting() {
    return stmtAllWaiting.all().map(rowToToken);
  }

  function getAllServing() {
    return stmtAllServing.all().map(rowToToken);
  }

  function getBoard() {
    const services = DEPT_CODES.map((dept) => {
      const service = SERVICES[dept];
      const serving = stmtServingByDept.get(dept);
      const waiting = stmtWaitingByDept.all(dept);
      return {
        dept,
        name: service.name,
        avgMinutes: service.avgMinutes,
        servingCode: serving ? serving.code : null,
        nextUpCodes: waiting.slice(0, 3).map((row) => row.code),
        waitingCount: waiting.length
      };
    });
    return { services, timestamp: Date.now() };
  }

  function callNext(dept) {
    const code = normalizeDept(dept);
    return withTransaction(() => {
      const current = stmtServingByDept.get(code);
      if (current) {
        return { token: null, alreadyServing: true };
      }
      const next = stmtNextCandidate.get(code);
      if (!next) {
        return { token: null, alreadyServing: false };
      }
      stmtMarkServing.run(Date.now(), next.code);
      return { token: rowToToken(stmtGetByCode.get(next.code)), alreadyServing: false };
    });
  }

  function getServing(dept) {
    const code = normalizeDept(dept);
    return rowToToken(stmtServingByDept.get(code));
  }

  function finishServing(dept, nextStatus) {
    const code = normalizeDept(dept);
    return withTransaction(() => {
      const current = stmtServingByDept.get(code);
      if (!current) {
        return null;
      }
      stmtFinishServing.run(nextStatus, Date.now(), current.code);
      return rowToToken(stmtGetByCode.get(current.code));
    });
  }

  function clearAll() {
    withTransaction(() => {
      stmtClearTokens.run();
      stmtResetCounters.run();
    });
  }

  function getSummary() {
    const rows = stmtSummaryAll.all();
    const byDept = {};
    DEPT_CODES.forEach((dept) => {
      byDept[dept] = {
        dept,
        name: SERVICES[dept].name,
        issued: 0,
        seen: 0,
        missed: 0,
        waiting: 0,
        serving: 0,
        calledCount: 0,
        totalWaitMs: 0,
        avgWaitMinutes: null
      };
    });

    const totals = {
      issued: 0,
      seen: 0,
      missed: 0,
      waiting: 0,
      serving: 0,
      calledCount: 0,
      totalWaitMs: 0,
      avgWaitMinutes: null
    };

    rows.forEach((row) => {
      const bucket = byDept[row.dept];
      if (!bucket) return;

      bucket.issued += 1;
      totals.issued += 1;

      if (row.status === "done") {
        bucket.seen += 1;
        totals.seen += 1;
      } else if (row.status === "no-show") {
        bucket.missed += 1;
        totals.missed += 1;
      } else if (row.status === "waiting") {
        bucket.waiting += 1;
        totals.waiting += 1;
      } else if (row.status === "serving") {
        bucket.serving += 1;
        totals.serving += 1;
      }

      if (row.called_at !== null && row.called_at !== undefined) {
        const waitMs = Math.max(0, Number(row.called_at) - Number(row.ready_at));
        bucket.calledCount += 1;
        bucket.totalWaitMs += waitMs;
        totals.calledCount += 1;
        totals.totalWaitMs += waitMs;
      }
    });

    DEPT_CODES.forEach((dept) => {
      const b = byDept[dept];
      b.avgWaitMinutes = b.calledCount > 0
        ? Math.round((b.totalWaitMs / b.calledCount / 60000) * 10) / 10
        : null;
      delete b.calledCount;
      delete b.totalWaitMs;
    });

    totals.avgWaitMinutes = totals.calledCount > 0
      ? Math.round((totals.totalWaitMs / totals.calledCount / 60000) * 10) / 10
      : null;
    delete totals.calledCount;
    delete totals.totalWaitMs;

    return {
      services: DEPT_CODES.map((dept) => byDept[dept]),
      totals
    };
  }

  function exportCsv() {
    const rows = stmtSummaryAll.all();
    const lines = ["token,service,visit_type,priority,issued_time,called_time,status"];

    rows.forEach((row) => {
      const serviceName = SERVICES[row.dept] ? SERVICES[row.dept].name : row.dept;
      const visitType = row.type === "appointment" && row.slot
        ? `appointment (${row.slot})`
        : row.type;
      const priorityLabel = row.priority ? "Yes" : "No";
      const issuedIso = new Date(row.created_at).toISOString();
      const calledIso = row.called_at !== null && row.called_at !== undefined
        ? new Date(row.called_at).toISOString()
        : "";

      lines.push([
        csvCell(row.code),
        csvCell(serviceName),
        csvCell(visitType),
        csvCell(priorityLabel),
        csvCell(issuedIso),
        csvCell(calledIso),
        csvCell(row.status)
      ].join(","));
    });

    return lines.join("\r\n") + "\r\n";
  }

  function close() {
    db.close();
  }

  return {
    SERVICES,
    DEPT_CODES,
    normalizeDept,
    normalizeTokenCode,
    issueToken,
    getTokenDetails,
    getQueue,
    getAllWaiting,
    getAllServing,
    getBoard,
    callNext,
    getServing,
    finishServing,
    clearAll,
    getSummary,
    exportCsv,
    close
  };
}

module.exports = {
  SERVICES,
  DEPT_CODES,
  createQueueStore
};
