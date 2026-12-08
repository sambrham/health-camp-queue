"use strict";

const crypto = require("node:crypto");
const os = require("node:os");
const path = require("node:path");
const express = require("express");
const { createQueueStore } = require("./db");

function getLocalNetworkUrls(port) {
  const interfaces = os.networkInterfaces();
  const urls = [];
  Object.keys(interfaces).forEach((name) => {
    (interfaces[name] || []).forEach((info) => {
      if (info && info.family === "IPv4" && !info.internal) {
        urls.push(`http://${info.address}:${port}`);
      }
    });
  });
  return urls;
}

function pinsMatch(expected, actual) {
  if (typeof expected !== "string" || typeof actual !== "string") {
    return false;
  }
  const a = Buffer.from(expected, "utf8");
  const b = Buffer.from(actual, "utf8");
  if (a.length !== b.length || a.length === 0) {
    return false;
  }
  return crypto.timingSafeEqual(a, b);
}

function createRateLimiter(options) {
  const windowMs = options.windowMs;
  const maxRequests = options.maxRequests;
  const buckets = new Map();

  return function rateLimit(req, res, next) {
    const key = req.ip || req.socket.remoteAddress || "unknown";
    const now = Date.now();
    const cutoff = now - windowMs;
    const recent = (buckets.get(key) || []).filter((ts) => ts > cutoff);

    if (recent.length >= maxRequests) {
      res.status(429).json({
        error: "Too many token requests from this device. Please wait a moment and try again."
      });
      return;
    }

    recent.push(now);
    buckets.set(key, recent);
    next();
  };
}

function createApp(options) {
  const opts = options || {};
  const store = createQueueStore(opts.dbPath || process.env.DB_PATH);
  const getStaffPin = typeof opts.getStaffPin === "function"
    ? opts.getStaffPin
    : () => (process.env.STAFF_PIN || "").trim();

  const rateLimitMax = Number(opts.rateLimitMax || process.env.RATE_LIMIT_MAX || 20);
  const rateLimitWindowMs = Number(opts.rateLimitWindowMs || process.env.RATE_LIMIT_WINDOW_MS || 60000);
  const tokenRateLimiter = createRateLimiter({
    windowMs: rateLimitWindowMs,
    maxRequests: rateLimitMax
  });

  const sseClients = new Set();
  const app = express();

  app.disable("x-powered-by");
  app.use(express.json({ limit: "32kb" }));

  function broadcastEvent(action, dept, code) {
    // Never include patient names or phone numbers in public SSE payloads.
    const payload = JSON.stringify({
      action,
      dept: dept || null,
      code: code || null,
      ts: Date.now()
    });
    sseClients.forEach((clientRes) => {
      try {
        clientRes.write(`event: queue\ndata: ${payload}\n\n`);
      } catch (_) {
        sseClients.delete(clientRes);
      }
    });
  }

  function requireStaffPin(req, res, next) {
    const expectedPin = getStaffPin();
    if (!expectedPin) {
      res.status(503).json({
        error: "STAFF_PIN is not configured on the server. Set the STAFF_PIN environment variable and restart the server."
      });
      return;
    }

    const providedPin = String(req.get("x-staff-pin") || "").trim();
    if (!pinsMatch(expectedPin, providedPin)) {
      res.status(401).json({
        error: "Invalid or missing staff PIN."
      });
      return;
    }

    next();
  }

  // Lightweight synchronous detection script loaded by pages before defer scripts.
  app.get("/api/boot.js", (req, res) => {
    res.setHeader("Cache-Control", "no-store");
    res.type("application/javascript; charset=utf-8");
    res.send("window.__HCQ_SERVER__ = true;\n");
  });

  // Server-Sent Events stream for real-time updates.
  app.get("/api/events", (req, res) => {
    res.writeHead(200, {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive"
    });
    res.write(`event: connected\ndata: ${JSON.stringify({ ok: true, ts: Date.now() })}\n\n`);

    sseClients.add(res);
    const heartbeat = setInterval(() => {
      try {
        res.write(": keep-alive\n\n");
      } catch (_) {
        clearInterval(heartbeat);
        sseClients.delete(res);
      }
    }, 25000);
    if (typeof heartbeat.unref === "function") {
      heartbeat.unref();
    }

    req.on("close", () => {
      clearInterval(heartbeat);
      sseClients.delete(res);
    });
  });

  // Public endpoints
  app.post("/api/tokens", tokenRateLimiter, (req, res) => {
    try {
      const result = store.issueToken(req.body);
      broadcastEvent("issue", result.token.dept, result.token.code);
      res.status(201).json(result);
    } catch (err) {
      res.status(err.statusCode || 400).json({
        error: err.message || "Invalid token request.",
        field: err.field || null
      });
    }
  });

  app.get("/api/tokens/:code", (req, res) => {
    const result = store.getTokenDetails(req.params.code);
    if (!result) {
      res.status(404).json({ error: "Token not found." });
      return;
    }
    res.json(result);
  });

  app.get("/api/queue/:dept", (req, res) => {
    try {
      const queueData = store.getQueue(req.params.dept);
      res.json(queueData);
    } catch (err) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  app.get("/api/board", (req, res) => {
    res.json(store.getBoard());
  });

  // Staff-protected endpoints
  app.post("/api/staff/verify", requireStaffPin, (req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/counters/:dept/next", requireStaffPin, (req, res) => {
    try {
      const dept = store.normalizeDept(req.params.dept);
      const result = store.callNext(dept);
      if (result.token) {
        broadcastEvent("callNext", dept, result.token.code);
      }
      res.json({ token: result.token, alreadyServing: result.alreadyServing });
    } catch (err) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  app.post("/api/counters/:dept/again", requireStaffPin, (req, res) => {
    try {
      const dept = store.normalizeDept(req.params.dept);
      const token = store.getServing(dept);
      if (!token) {
        res.status(404).json({ error: "No patient is currently being served at this counter." });
        return;
      }
      broadcastEvent("callAgain", dept, token.code);
      res.json({ token });
    } catch (err) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  app.post("/api/counters/:dept/done", requireStaffPin, (req, res) => {
    try {
      const dept = store.normalizeDept(req.params.dept);
      const token = store.finishServing(dept, "done");
      if (token) {
        broadcastEvent("done", dept, token.code);
      }
      res.json({ token });
    } catch (err) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  app.post("/api/counters/:dept/skip", requireStaffPin, (req, res) => {
    try {
      const dept = store.normalizeDept(req.params.dept);
      const token = store.finishServing(dept, "no-show");
      if (token) {
        broadcastEvent("no-show", dept, token.code);
      }
      res.json({ token });
    } catch (err) {
      res.status(err.statusCode || 400).json({ error: err.message });
    }
  });

  app.post("/api/admin/clear", requireStaffPin, (req, res) => {
    store.clearAll();
    broadcastEvent("clear", null, null);
    res.json({ ok: true });
  });

  app.get("/api/staff/summary", requireStaffPin, (req, res) => {
    res.json(store.getSummary());
  });

  app.get("/api/staff/export.csv", requireStaffPin, (req, res) => {
    const csv = store.exportCsv();
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", 'attachment; filename="camp-queue-summary.csv"');
    res.send(csv);
  });

  // Protect server internals and hidden files from static serving.
  const projectRoot = path.join(__dirname, "..");
  app.use((req, res, next) => {
    const reqPath = req.path || "/";
    if (
      reqPath.startsWith("/server") ||
      reqPath.startsWith("/docs") ||
      reqPath.startsWith("/tests") ||
      /\/\./.test(reqPath)
    ) {
      res.status(404).send("Not found");
      return;
    }
    next();
  });

  app.use(express.static(projectRoot, {
    index: "index.html",
    extensions: ["html"]
  }));

  function close() {
    sseClients.forEach((clientRes) => {
      try {
        clientRes.end();
      } catch (_) {}
    });
    sseClients.clear();
    store.close();
  }

  return { app, store, close };
}

if (require.main === module) {
  const port = Number(process.env.PORT || 3000);
  const host = "0.0.0.0";
  const staffPin = (process.env.STAFF_PIN || "").trim();
  const { app, close } = createApp();

  if (!staffPin) {
    console.warn("WARNING: STAFF_PIN is not set.");
    console.warn('Staff counter actions and camp summary will stay locked until you set it, e.g.:');
    console.warn('  $env:STAFF_PIN = "1234"; npm start');
  }

  const server = app.listen(port, host, () => {
    const actualPort = server.address().port;
    console.log("Digital Queue Management System for Health Camps server is running:");
    console.log(`  Local URL:   http://localhost:${actualPort}`);
    const lanUrls = getLocalNetworkUrls(actualPort);
    if (lanUrls.length > 0) {
      lanUrls.forEach((url) => console.log(`  Network URL: ${url}`));
    } else {
      console.log("  Network URL: (no active non-internal IPv4 interface detected)");
    }
  });

  const shutdown = () => {
    server.close(() => {
      close();
      process.exit(0);
    });
  };
  process.on("SIGINT", shutdown);
  process.on("SIGTERM", shutdown);
}

module.exports = {
  createApp,
  getLocalNetworkUrls
};
