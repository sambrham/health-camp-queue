(function (globalScope) {
  "use strict";

  const STORAGE_KEY = "hcq.v1";
  const STAFF_PIN_SESSION_KEY = "hcq.staff.pin";
  const POLL_FALLBACK_MS = 3000;

  const SERVICES = Object.freeze({
    G: Object.freeze({ code: "G", name: "General medicine", avgMinutes: 8 }),
    E: Object.freeze({ code: "E", name: "Eye check", avgMinutes: 6 }),
    D: Object.freeze({ code: "D", name: "Dental", avgMinutes: 10 }),
    P: Object.freeze({ code: "P", name: "Child health", avgMinutes: 7 })
  });

  const DEPT_CODES = Object.freeze(Object.keys(SERVICES));
  const listeners = new Set();
  const connectionListeners = new Set();
  const memoryFallback = { store: null };

  let serverMode = Boolean(globalScope && globalScope.__HCQ_SERVER__);
  let connectionState = serverMode
    ? { mode: "online", label: "Connecting…", detail: "Connecting to camp server" }
    : { mode: "offline", label: "Offline demo mode", detail: "Using browser storage on this device" };

  let eventSource = null;
  let pollTimer = null;

  function createEmptyState() {
    return {
      version: 1,
      counters: { G: 0, E: 0, D: 0, P: 0 },
      tokens: []
    };
  }

  function getStorage() {
    try {
      if (globalScope && globalScope.localStorage) {
        return globalScope.localStorage;
      }
    } catch (err) {
      // Fall back to in-memory store when localStorage is unavailable.
    }
    return null;
  }

  function getSessionStorage() {
    try {
      if (globalScope && globalScope.sessionStorage) {
        return globalScope.sessionStorage;
      }
    } catch (err) {
      // Ignore sessionStorage errors in restricted contexts.
    }
    return null;
  }

  function cloneToken(token) {
    return token ? Object.assign({}, token) : null;
  }

  function normalizeDept(dept) {
    const code = typeof dept === "string" ? dept.trim().toUpperCase() : "";
    if (!Object.prototype.hasOwnProperty.call(SERVICES, code)) {
      throw new Error(
        `Invalid department "${dept}". Expected one of: ${DEPT_CODES.join(", ")}.`
      );
    }
    return code;
  }

  function normalizeType(type) {
    if (type === undefined || type === null || type === "") {
      return "walk-in";
    }
    const normalized = String(type).trim().toLowerCase();
    if (normalized !== "walk-in" && normalized !== "appointment") {
      throw new Error(
        `Invalid visit type "${type}". Expected "walk-in" or "appointment".`
      );
    }
    return normalized;
  }

  function parseReadyAt(type, slot, nowMs) {
    if (type === "walk-in") {
      return nowMs;
    }
    if (typeof slot === "number" && Number.isFinite(slot)) {
      return slot;
    }
    if (slot instanceof Date && Number.isFinite(slot.getTime())) {
      return slot.getTime();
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
    throw new Error("Appointments require a valid slot time.");
  }

  function readState() {
    const storage = getStorage();
    let raw = null;

    if (storage) {
      try {
        raw = storage.getItem(STORAGE_KEY);
      } catch (err) {
        raw = memoryFallback.store;
      }
    } else {
      raw = memoryFallback.store;
    }

    if (!raw) {
      return createEmptyState();
    }

    try {
      const parsed = JSON.parse(raw);
      if (!parsed || typeof parsed !== "object" || !Array.isArray(parsed.tokens)) {
        return createEmptyState();
      }
      const counters = Object.assign({ G: 0, E: 0, D: 0, P: 0 }, parsed.counters || {});
      return {
        version: 1,
        counters,
        tokens: parsed.tokens.map(cloneToken)
      };
    } catch (err) {
      return createEmptyState();
    }
  }

  function writeState(state) {
    const serialized = JSON.stringify(state);
    const storage = getStorage();
    if (storage) {
      try {
        storage.setItem(STORAGE_KEY, serialized);
        return;
      } catch (err) {
        // Fall through to in-memory backup if quota/security error occurs.
      }
    }
    memoryFallback.store = serialized;
  }

  function compareTokens(a, b) {
    const priorityA = Boolean(a.priority);
    const priorityB = Boolean(b.priority);
    if (priorityA !== priorityB) {
      return priorityA ? -1 : 1;
    }
    if (a.readyAt !== b.readyAt) {
      return a.readyAt - b.readyAt;
    }
    if (a.createdAt !== b.createdAt) {
      return a.createdAt - b.createdAt;
    }
    return a.seq - b.seq;
  }

  function setConnectionState(next) {
    if (
      connectionState.mode === next.mode &&
      connectionState.label === next.label &&
      connectionState.detail === next.detail
    ) {
      return;
    }
    connectionState = Object.assign({}, next);
    const snapshot = Object.assign({}, connectionState);
    connectionListeners.forEach(function (fn) {
      try {
        fn(snapshot);
      } catch (err) {
        // Isolate subscriber errors.
      }
    });
  }

  function getConnectionStatus() {
    return Object.assign({}, connectionState);
  }

  function onConnectionChange(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("onConnectionChange expects a callback function.");
    }
    connectionListeners.add(listener);
    return function unsubscribe() {
      connectionListeners.delete(listener);
    };
  }

  function isServerMode() {
    return serverMode;
  }

  function notifyListeners(action, token, state, extra) {
    const payload = Object.assign(
      {
        action,
        token: cloneToken(token),
        state: state
          ? {
              version: state.version,
              counters: Object.assign({}, state.counters),
              tokens: state.tokens.map(cloneToken)
            }
          : null
      },
      extra || {}
    );

    listeners.forEach(function (fn) {
      try {
        fn(payload);
      } catch (err) {
        // Isolate subscriber errors so other listeners continue updating.
      }
    });

    if (
      globalScope &&
      typeof globalScope.dispatchEvent === "function" &&
      typeof globalScope.CustomEvent === "function"
    ) {
      globalScope.dispatchEvent(new globalScope.CustomEvent("hcq:change", { detail: payload }));
    }
  }

  // Staff session PIN helpers (sessionStorage only).
  function getStaffPin() {
    const ss = getSessionStorage();
    if (!ss) return "";
    try {
      return ss.getItem(STAFF_PIN_SESSION_KEY) || "";
    } catch (err) {
      return "";
    }
  }

  function setStaffPin(pin) {
    const ss = getSessionStorage();
    if (!ss) return;
    try {
      if (pin) {
        ss.setItem(STAFF_PIN_SESSION_KEY, String(pin));
      } else {
        ss.removeItem(STAFF_PIN_SESSION_KEY);
      }
    } catch (err) {
      // Ignore storage errors.
    }
  }

  // Offline synchronous helpers
  function offlineIssueToken(options) {
    const input = options || {};
    const dept = normalizeDept(input.dept);
    const type = normalizeType(input.type);
    const now = Date.now();
    const readyAt = parseReadyAt(type, input.slot, now);
    const state = readState();

    const nextSeq = (Number(state.counters[dept]) || 0) + 1;
    state.counters[dept] = nextSeq;

    const token = {
      code: dept + "-" + String(nextSeq).padStart(3, "0"),
      seq: nextSeq,
      dept,
      name: String(input.name || "").trim(),
      phone: String(input.phone || "").trim(),
      type,
      slot: type === "appointment" ? input.slot : null,
      readyAt,
      priority: Boolean(input.priority),
      status: "waiting",
      createdAt: now,
      calledAt: null,
      completedAt: null
    };

    state.tokens.push(token);
    writeState(state);
    notifyListeners("issue", token, state);
    return cloneToken(token);
  }

  function offlineGetToken(code) {
    if (typeof code !== "string" || !code.trim()) {
      return null;
    }
    const normalized = code.trim().toUpperCase();
    const state = readState();
    const match = state.tokens.find(function (t) {
      return t.code === normalized;
    });
    return cloneToken(match || null);
  }

  function offlineWaitingList(dept) {
    const state = readState();
    const filterDept = dept !== undefined && dept !== null && dept !== "" ? normalizeDept(dept) : null;

    return state.tokens
      .filter(function (t) {
        return t.status === "waiting" && (!filterDept || t.dept === filterDept);
      })
      .sort(compareTokens)
      .map(cloneToken);
  }

  function offlineServingNow(dept) {
    const state = readState();
    if (dept !== undefined && dept !== null && dept !== "") {
      const normalized = normalizeDept(dept);
      const current = state.tokens.find(function (t) {
        return t.dept === normalized && t.status === "serving";
      });
      return cloneToken(current || null);
    }

    return state.tokens
      .filter(function (t) {
        return t.status === "serving";
      })
      .map(cloneToken);
  }

  function offlineCallNext(dept) {
    const normalized = normalizeDept(dept);
    const state = readState();

    const alreadyServing = state.tokens.some(function (t) {
      return t.dept === normalized && t.status === "serving";
    });
    if (alreadyServing) {
      return null;
    }

    const candidates = state.tokens
      .filter(function (t) {
        return t.dept === normalized && t.status === "waiting";
      })
      .sort(compareTokens);

    if (candidates.length === 0) {
      return null;
    }

    const nextCode = candidates[0].code;
    const target = state.tokens.find(function (t) {
      return t.code === nextCode;
    });
    target.status = "serving";
    target.calledAt = Date.now();

    writeState(state);
    notifyListeners("callNext", target, state);
    return cloneToken(target);
  }

  function offlineFinishServing(dept, nextStatus) {
    const normalized = normalizeDept(dept);
    const state = readState();
    const target = state.tokens.find(function (t) {
      return t.dept === normalized && t.status === "serving";
    });

    if (!target) {
      return null;
    }

    target.status = nextStatus;
    target.completedAt = Date.now();

    writeState(state);
    notifyListeners(nextStatus, target, state);
    return cloneToken(target);
  }

  function offlineEstimateWait(tokenInput) {
    let token = null;
    if (typeof tokenInput === "string") {
      token = offlineGetToken(tokenInput);
    } else if (tokenInput && typeof tokenInput === "object") {
      token = tokenInput.code ? offlineGetToken(tokenInput.code) || tokenInput : tokenInput;
    }

    if (!token || token.status !== "waiting") {
      return 0;
    }

    const dept = normalizeDept(token.dept);
    const queue = offlineWaitingList(dept);
    const position = queue.findIndex(function (t) {
      return t.code === token.code;
    });

    if (position === -1) {
      return 0;
    }

    const activeOffset = offlineServingNow(dept) ? 1 : 0;
    return (position + activeOffset) * SERVICES[dept].avgMinutes;
  }

  function offlineGetBoard() {
    const services = DEPT_CODES.map(function (dept) {
      const service = SERVICES[dept];
      const serving = offlineServingNow(dept);
      const waiting = offlineWaitingList(dept);
      return {
        dept,
        name: service.name,
        avgMinutes: service.avgMinutes,
        servingCode: serving ? serving.code : null,
        nextUpCodes: waiting.slice(0, 3).map(function (t) { return t.code; }),
        waitingCount: waiting.length
      };
    });
    return { services, timestamp: Date.now() };
  }

  function offlineGetQueue(dept) {
    const normalized = normalizeDept(dept);
    const state = readState();
    const serving = offlineServingNow(normalized);
    const waiting = offlineWaitingList(normalized);
    const stats = { waiting: 0, seen: 0, missed: 0, totalAll: state.tokens.length };

    state.tokens.forEach(function (t) {
      if (t.dept !== normalized) return;
      if (t.status === "waiting") stats.waiting += 1;
      else if (t.status === "done") stats.seen += 1;
      else if (t.status === "no-show") stats.missed += 1;
    });

    return {
      dept: normalized,
      service: SERVICES[normalized],
      serving,
      waiting,
      stats
    };
  }

  function offlineGetSummary() {
    const state = readState();
    const byDept = {};
    DEPT_CODES.forEach(function (dept) {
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

    state.tokens.forEach(function (t) {
      const b = byDept[t.dept];
      if (!b) return;
      b.issued += 1;
      totals.issued += 1;
      if (t.status === "done") {
        b.seen += 1;
        totals.seen += 1;
      } else if (t.status === "no-show") {
        b.missed += 1;
        totals.missed += 1;
      } else if (t.status === "waiting") {
        b.waiting += 1;
        totals.waiting += 1;
      } else if (t.status === "serving") {
        b.serving += 1;
        totals.serving += 1;
      }
      if (t.calledAt !== null && t.calledAt !== undefined) {
        const waitMs = Math.max(0, Number(t.calledAt) - Number(t.readyAt));
        b.calledCount += 1;
        b.totalWaitMs += waitMs;
        totals.calledCount += 1;
        totals.totalWaitMs += waitMs;
      }
    });

    DEPT_CODES.forEach(function (dept) {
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
      services: DEPT_CODES.map(function (d) { return byDept[d]; }),
      totals
    };
  }

  function csvCell(value) {
    const str = value === undefined || value === null ? "" : String(value);
    if (/[",\r\n]/.test(str)) {
      return '"' + str.replace(/"/g, '""') + '"';
    }
    return str;
  }

  function offlineExportCsv() {
    const state = readState();
    const lines = ["token,service,visit_type,priority,issued_time,called_time,status"];
    state.tokens.forEach(function (t) {
      const serviceName = SERVICES[t.dept] ? SERVICES[t.dept].name : t.dept;
      const visitType = t.type === "appointment" && t.slot
        ? "appointment (" + t.slot + ")"
        : t.type;
      const priorityLabel = t.priority ? "Yes" : "No";
      const issuedIso = new Date(t.createdAt).toISOString();
      const calledIso = t.calledAt !== null && t.calledAt !== undefined
        ? new Date(t.calledAt).toISOString()
        : "";
      lines.push([
        csvCell(t.code),
        csvCell(serviceName),
        csvCell(visitType),
        csvCell(priorityLabel),
        csvCell(issuedIso),
        csvCell(calledIso),
        csvCell(t.status)
      ].join(","));
    });
    return lines.join("\r\n") + "\r\n";
  }

  // Online REST API helpers
  function apiFetch(url, options) {
    const opts = Object.assign({ headers: {} }, options || {});
    if (opts.staffAuth) {
      const pin = getStaffPin();
      if (pin) {
        opts.headers["X-Staff-Pin"] = pin;
      }
      delete opts.staffAuth;
    }

    return globalScope.fetch(url, opts).then(
      function (res) {
        if (connectionState.mode === "offline") {
          setConnectionState({
            mode: eventSource && eventSource.readyState === 1 ? "online" : "polling",
            label: eventSource && eventSource.readyState === 1 ? "Live synced" : "Live (3s poll)",
            detail: "Connected to camp server"
          });
        }
        return res.text().then(function (text) {
          let data = null;
          if (text) {
            try {
              data = JSON.parse(text);
            } catch (e) {
              data = text;
            }
          }
          if (!res.ok) {
            const message = data && data.error ? data.error : "Request failed (" + res.status + ").";
            const err = new Error(message);
            err.status = res.status;
            err.field = data && data.field ? data.field : null;
            throw err;
          }
          return data;
        });
      },
      function (networkErr) {
        serverMode = false;
        stopPolling();
        if (eventSource) {
          try {
            eventSource.close();
          } catch (_) {}
          eventSource = null;
        }
        setConnectionState({
          mode: "offline",
          label: "Offline demo mode",
          detail: "Server unreachable; using browser storage"
        });
        throw networkErr;
      }
    );
  }

  function startPolling() {
    if (pollTimer || !globalScope || typeof globalScope.setInterval !== "function") {
      return;
    }
    pollTimer = globalScope.setInterval(function () {
      notifyListeners("poll", null, null);
    }, POLL_FALLBACK_MS);
  }

  function stopPolling() {
    if (pollTimer && globalScope && typeof globalScope.clearInterval === "function") {
      globalScope.clearInterval(pollTimer);
      pollTimer = null;
    }
  }

  function connectEvents() {
    if (!serverMode || !globalScope) {
      return;
    }
    if (typeof globalScope.EventSource !== "function") {
      setConnectionState({
        mode: "polling",
        label: "Live (3s poll)",
        detail: "Polling camp server every 3 seconds"
      });
      startPolling();
      return;
    }

    try {
      eventSource = new globalScope.EventSource("api/events");

      eventSource.addEventListener("connected", function () {
        stopPolling();
        setConnectionState({
          mode: "online",
          label: "Live synced",
          detail: "Connected to camp server (SSE)"
        });
      });

      eventSource.onopen = function () {
        stopPolling();
        setConnectionState({
          mode: "online",
          label: "Live synced",
          detail: "Connected to camp server (SSE)"
        });
      };

      eventSource.addEventListener("queue", function (event) {
        let data = {};
        try {
          data = JSON.parse(event.data);
        } catch (err) {
          data = {};
        }
        notifyListeners(data.action || "sse", null, null, {
          dept: data.dept || null,
          code: data.code || null
        });
      });

      eventSource.onerror = function () {
        setConnectionState({
          mode: "polling",
          label: "Live (3s poll)",
          detail: "Reconnecting stream; polling every 3 seconds"
        });
        startPolling();
      };
    } catch (err) {
      setConnectionState({
        mode: "polling",
        label: "Live (3s poll)",
        detail: "Polling camp server every 3 seconds"
      });
      startPolling();
    }
  }

  // Public API functions (sync in offline mode, Promise in online server mode)
  function issueToken(options) {
    if (!serverMode) {
      return offlineIssueToken(options);
    }
    return apiFetch("api/tokens", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(options || {})
    }).then(function (data) {
      notifyListeners("issue", data.token, null, { dept: data.token.dept, code: data.token.code });
      return data.token;
    });
  }

  function getToken(code) {
    if (!serverMode) {
      return offlineGetToken(code);
    }
    if (typeof code !== "string" || !code.trim()) {
      return Promise.resolve(null);
    }
    return apiFetch("api/tokens/" + encodeURIComponent(code.trim())).then(
      function (data) {
        return data.token;
      },
      function (err) {
        if (err && err.status === 404) {
          return null;
        }
        throw err;
      }
    );
  }

  function getTokenDetails(code) {
    if (!serverMode) {
      const token = offlineGetToken(code);
      if (!token) return null;
      const waiting = offlineWaitingList(token.dept);
      const pos = token.status === "waiting"
        ? waiting.findIndex(function (t) { return t.code === token.code; })
        : -1;
      return {
        token,
        position: pos >= 0 ? pos + 1 : null,
        waitingCount: waiting.length,
        estimatedWait: offlineEstimateWait(token)
      };
    }
    if (typeof code !== "string" || !code.trim()) {
      return Promise.resolve(null);
    }
    return apiFetch("api/tokens/" + encodeURIComponent(code.trim())).then(
      function (data) {
        return data;
      },
      function (err) {
        if (err && err.status === 404) {
          return null;
        }
        throw err;
      }
    );
  }

  function waitingList(dept) {
    if (!serverMode) {
      return offlineWaitingList(dept);
    }
    const code = normalizeDept(dept);
    return apiFetch("api/queue/" + encodeURIComponent(code)).then(function (data) {
      return data.waiting || [];
    });
  }

  function servingNow(dept) {
    if (!serverMode) {
      return offlineServingNow(dept);
    }
    if (dept !== undefined && dept !== null && dept !== "") {
      const code = normalizeDept(dept);
      return apiFetch("api/queue/" + encodeURIComponent(code)).then(function (data) {
        return data.serving || null;
      });
    }
    return Promise.all(
      DEPT_CODES.map(function (d) {
        return apiFetch("api/queue/" + encodeURIComponent(d)).then(function (data) {
          return data.serving;
        });
      })
    ).then(function (list) {
      return list.filter(Boolean);
    });
  }

  function callNext(dept) {
    if (!serverMode) {
      return offlineCallNext(dept);
    }
    const code = normalizeDept(dept);
    return apiFetch("api/counters/" + encodeURIComponent(code) + "/next", {
      method: "POST",
      staffAuth: true
    }).then(function (data) {
      if (data.token) {
        notifyListeners("callNext", data.token, null, { dept: code, code: data.token.code });
      }
      return data.token || null;
    });
  }

  function callAgain(dept) {
    if (!serverMode) {
      return offlineServingNow(dept);
    }
    const code = normalizeDept(dept);
    return apiFetch("api/counters/" + encodeURIComponent(code) + "/again", {
      method: "POST",
      staffAuth: true
    }).then(function (data) {
      return data.token || null;
    });
  }

  function markDone(dept) {
    if (!serverMode) {
      return offlineFinishServing(dept, "done");
    }
    const code = normalizeDept(dept);
    return apiFetch("api/counters/" + encodeURIComponent(code) + "/done", {
      method: "POST",
      staffAuth: true
    }).then(function (data) {
      if (data.token) {
        notifyListeners("done", data.token, null, { dept: code, code: data.token.code });
      }
      return data.token || null;
    });
  }

  function markNoShow(dept) {
    if (!serverMode) {
      return offlineFinishServing(dept, "no-show");
    }
    const code = normalizeDept(dept);
    return apiFetch("api/counters/" + encodeURIComponent(code) + "/skip", {
      method: "POST",
      staffAuth: true
    }).then(function (data) {
      if (data.token) {
        notifyListeners("no-show", data.token, null, { dept: code, code: data.token.code });
      }
      return data.token || null;
    });
  }

  function clearAll() {
    if (!serverMode) {
      const storage = getStorage();
      if (storage) {
        try {
          storage.removeItem(STORAGE_KEY);
        } catch (err) {
          // Ignore storage errors.
        }
      }
      memoryFallback.store = null;
      const empty = createEmptyState();
      notifyListeners("clear", null, empty);
      return true;
    }
    return apiFetch("api/admin/clear", {
      method: "POST",
      staffAuth: true
    }).then(function () {
      notifyListeners("clear", null, null);
      return true;
    });
  }

  function estimateWait(tokenInput) {
    if (!serverMode) {
      return offlineEstimateWait(tokenInput);
    }
    const code = typeof tokenInput === "string"
      ? tokenInput
      : tokenInput && tokenInput.code
        ? tokenInput.code
        : "";
    if (!code) {
      return Promise.resolve(0);
    }
    return getTokenDetails(code).then(function (details) {
      return details ? details.estimatedWait : 0;
    });
  }

  function getBoard() {
    if (!serverMode) {
      return offlineGetBoard();
    }
    return apiFetch("api/board");
  }

  function getQueue(dept) {
    if (!serverMode) {
      return offlineGetQueue(dept);
    }
    const code = normalizeDept(dept);
    return apiFetch("api/queue/" + encodeURIComponent(code));
  }

  function getSummary() {
    if (!serverMode) {
      return offlineGetSummary();
    }
    return apiFetch("api/staff/summary", { staffAuth: true });
  }

  function exportCsv() {
    if (!serverMode) {
      return offlineExportCsv();
    }
    return apiFetch("api/staff/export.csv", { staffAuth: true });
  }

  function verifyPin(pin) {
    if (!serverMode) {
      return true;
    }
    return globalScope.fetch("api/staff/verify", {
      method: "POST",
      headers: { "X-Staff-Pin": String(pin || "").trim() }
    }).then(function (res) {
      return res.json().then(function (data) {
        if (!res.ok) {
          const err = new Error(data && data.error ? data.error : "PIN verification failed.");
          err.status = res.status;
          throw err;
        }
        setStaffPin(String(pin || "").trim());
        return true;
      });
    });
  }

  function subscribe(listener) {
    if (typeof listener !== "function") {
      throw new TypeError("subscribe expects a callback function.");
    }
    listeners.add(listener);
    return function unsubscribe() {
      listeners.delete(listener);
    };
  }

  if (globalScope && typeof globalScope.addEventListener === "function") {
    globalScope.addEventListener("storage", function (event) {
      if (!serverMode && (event.key === STORAGE_KEY || event.key === null)) {
        notifyListeners("storage", null, readState());
      }
    });
  }

  if (serverMode) {
    connectEvents();
  }

  const api = Object.freeze({
    STORAGE_KEY,
    SERVICES,
    issueToken,
    getToken,
    getTokenDetails,
    waitingList,
    servingNow,
    callNext,
    callAgain,
    markDone,
    markNoShow,
    clearAll,
    estimateWait,
    getBoard,
    getQueue,
    getSummary,
    exportCsv,
    verifyPin,
    getStaffPin,
    setStaffPin,
    isServerMode,
    getConnectionStatus,
    onConnectionChange,
    subscribe
  });

  if (globalScope) {
    globalScope.HCQueue = api;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);
