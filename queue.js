(function (globalScope) {
  "use strict";

  const STORAGE_KEY = "hcq.v1";

  const SERVICES = Object.freeze({
    G: Object.freeze({ code: "G", name: "General medicine", avgMinutes: 8 }),
    E: Object.freeze({ code: "E", name: "Eye check", avgMinutes: 6 }),
    D: Object.freeze({ code: "D", name: "Dental", avgMinutes: 10 }),
    P: Object.freeze({ code: "P", name: "Child health", avgMinutes: 7 })
  });

  const DEPT_CODES = Object.freeze(Object.keys(SERVICES));
  const listeners = new Set();
  const memoryFallback = { store: null };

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

  function notifyListeners(action, token, state) {
    const payload = {
      action,
      token: cloneToken(token),
      state: {
        version: state.version,
        counters: Object.assign({}, state.counters),
        tokens: state.tokens.map(cloneToken)
      }
    };

    listeners.forEach(function (fn) {
      try {
        fn(payload);
      } catch (err) {
        // Isolate subscriber errors so other listeners continue updating.
      }
    });

    if (globalScope && typeof globalScope.dispatchEvent === "function" && typeof globalScope.CustomEvent === "function") {
      globalScope.dispatchEvent(new globalScope.CustomEvent("hcq:change", { detail: payload }));
    }
  }

  function issueToken(options) {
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

  function getToken(code) {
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

  function waitingList(dept) {
    const state = readState();
    const filterDept = dept !== undefined && dept !== null && dept !== "" ? normalizeDept(dept) : null;

    return state.tokens
      .filter(function (t) {
        return t.status === "waiting" && (!filterDept || t.dept === filterDept);
      })
      .sort(compareTokens)
      .map(cloneToken);
  }

  function servingNow(dept) {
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

  function callNext(dept) {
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

  function finishServing(dept, nextStatus) {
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

  function markDone(dept) {
    return finishServing(dept, "done");
  }

  function markNoShow(dept) {
    return finishServing(dept, "no-show");
  }

  function estimateWait(tokenInput) {
    let token = null;
    if (typeof tokenInput === "string") {
      token = getToken(tokenInput);
    } else if (tokenInput && typeof tokenInput === "object") {
      token = tokenInput.code ? getToken(tokenInput.code) || tokenInput : tokenInput;
    }

    if (!token || token.status !== "waiting") {
      return 0;
    }

    const dept = normalizeDept(token.dept);
    const queue = waitingList(dept);
    const position = queue.findIndex(function (t) {
      return t.code === token.code;
    });

    if (position === -1) {
      return 0;
    }

    const activeOffset = servingNow(dept) ? 1 : 0;
    return (position + activeOffset) * SERVICES[dept].avgMinutes;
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
      if (event.key === STORAGE_KEY || event.key === null) {
        notifyListeners("storage", null, readState());
      }
    });
  }

  const api = Object.freeze({
    STORAGE_KEY,
    SERVICES,
    issueToken,
    getToken,
    waitingList,
    servingNow,
    callNext,
    markDone,
    markNoShow,
    estimateWait,
    subscribe
  });

  if (globalScope) {
    globalScope.HCQueue = api;
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = api;
  }
})(typeof window !== "undefined" ? window : globalThis);

