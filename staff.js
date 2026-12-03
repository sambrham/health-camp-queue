(function (globalScope) {
  "use strict";

  var DEPT_STORAGE_KEY = "hcq.staff.dept";

  function formatSpokenCode(code) {
    var match = /^([A-Z]+)-0*(\d+)$/i.exec(String(code || "").trim());
    if (!match) {
      return String(code || "");
    }
    return match[1].toUpperCase() + " " + Number(match[2]);
  }

  function buildAnnouncementText(token, serviceName) {
    return "Token " + formatSpokenCode(token.code) + ", please come to the " + serviceName + " counter";
  }

  function formatVisitDetails(token) {
    if (token.type === "appointment") {
      return "Appointment (" + (token.slot || "scheduled") + ")";
    }
    return "Walk-in";
  }

  function initStaffPage() {
    var queue = globalScope.HCQueue;
    if (!queue) {
      return;
    }

    var deptSelect = document.getElementById("staff-dept");
    var servingDeptLabel = document.getElementById("serving-dept-label");
    var servingContent = document.getElementById("serving-content");
    var announcer = document.getElementById("staff-announcer");

    var btnCallNext = document.getElementById("btn-call-next");
    var btnCallAgain = document.getElementById("btn-call-again");
    var btnMarkDone = document.getElementById("btn-mark-done");
    var btnNoShow = document.getElementById("btn-no-show");
    var btnClearAll = document.getElementById("btn-clear-all");

    var waitingListEl = document.getElementById("waiting-list");
    var waitingEmptyEl = document.getElementById("waiting-empty");
    var waitingCountPill = document.getElementById("waiting-count-pill");

    var statWaitingEl = document.getElementById("stat-waiting");
    var statSeenEl = document.getElementById("stat-seen");
    var statMissedEl = document.getElementById("stat-missed");

    var confirmBackdrop = document.getElementById("confirm-backdrop");
    var confirmDialog = document.getElementById("confirm-dialog");
    var confirmTitle = document.getElementById("confirm-title");
    var confirmMessage = document.getElementById("confirm-message");
    var confirmCancelBtn = document.getElementById("confirm-cancel");
    var confirmOkBtn = document.getElementById("confirm-ok");

    if (!deptSelect || !servingContent || !waitingListEl) {
      return;
    }

    var pendingConfirmAction = null;
    var lastFocusedElement = null;

    function announce(message) {
      if (!announcer) {
        return;
      }
      announcer.textContent = "";
      globalScope.setTimeout(function () {
        announcer.textContent = message;
      }, 20);
    }

    function loadSavedDept() {
      try {
        var saved = globalScope.localStorage.getItem(DEPT_STORAGE_KEY);
        if (saved && queue.SERVICES[saved]) {
          return saved;
        }
      } catch (err) {
        // Ignore storage errors in restricted contexts.
      }
      return "G";
    }

    function saveDept(dept) {
      try {
        globalScope.localStorage.setItem(DEPT_STORAGE_KEY, dept);
      } catch (err) {
        // Ignore storage errors in restricted contexts.
      }
    }

    function readRawTokens(stateOverride) {
      if (stateOverride && Array.isArray(stateOverride.tokens)) {
        return stateOverride.tokens;
      }
      try {
        var raw = globalScope.localStorage.getItem(queue.STORAGE_KEY);
        if (!raw) {
          return [];
        }
        var parsed = JSON.parse(raw);
        return parsed && Array.isArray(parsed.tokens) ? parsed.tokens : [];
      } catch (err) {
        return [];
      }
    }

    function getStats(dept, stateOverride) {
      var tokens = readRawTokens(stateOverride);
      var stats = { waiting: 0, seen: 0, missed: 0, totalAll: tokens.length };
      tokens.forEach(function (t) {
        if (t.dept !== dept) {
          return;
        }
        if (t.status === "waiting") {
          stats.waiting += 1;
        } else if (t.status === "done") {
          stats.seen += 1;
        } else if (t.status === "no-show") {
          stats.missed += 1;
        }
      });
      return stats;
    }

    function createPriorityBadge() {
      var badge = document.createElement("span");
      badge.className = "priority-badge";
      badge.textContent = "Priority";
      return badge;
    }

    function renderServing(serving) {
      servingContent.textContent = "";

      if (!serving) {
        var emptyP = document.createElement("p");
        emptyP.className = "serving-empty";
        emptyP.textContent = "No one at the counter. Press Call next.";
        servingContent.appendChild(emptyP);
        return;
      }

      var codeEl = document.createElement("p");
      codeEl.className = "serving-code";
      codeEl.textContent = serving.code;

      var nameEl = document.createElement("p");
      nameEl.className = "serving-name";
      nameEl.textContent = serving.name || "Patient";

      var metaEl = document.createElement("div");
      metaEl.className = "serving-meta";

      var visitSpan = document.createElement("span");
      visitSpan.className = "visit-pill";
      visitSpan.textContent = formatVisitDetails(serving);
      metaEl.appendChild(visitSpan);

      if (serving.priority) {
        metaEl.appendChild(createPriorityBadge());
      }

      servingContent.appendChild(codeEl);
      servingContent.appendChild(nameEl);
      servingContent.appendChild(metaEl);
    }

    function renderWaitingList(waiting) {
      waitingListEl.textContent = "";
      waitingCountPill.textContent = waiting.length + " waiting";

      if (waiting.length === 0) {
        waitingEmptyEl.hidden = false;
        return;
      }

      waitingEmptyEl.hidden = true;
      waiting.forEach(function (token) {
        var li = document.createElement("li");
        li.className = "waiting-item";

        var mainGroup = document.createElement("div");
        mainGroup.className = "waiting-item__main";

        var codeSpan = document.createElement("span");
        codeSpan.className = "waiting-item__code";
        codeSpan.textContent = token.code;

        var nameSpan = document.createElement("span");
        nameSpan.className = "waiting-item__name";
        nameSpan.textContent = token.name || "Patient";

        mainGroup.appendChild(codeSpan);
        mainGroup.appendChild(nameSpan);

        var metaGroup = document.createElement("div");
        metaGroup.className = "waiting-item__meta";

        var visitSpan = document.createElement("span");
        visitSpan.className = "visit-pill";
        visitSpan.textContent = formatVisitDetails(token);
        metaGroup.appendChild(visitSpan);

        if (token.priority) {
          metaGroup.appendChild(createPriorityBadge());
        }

        li.appendChild(mainGroup);
        li.appendChild(metaGroup);
        waitingListEl.appendChild(li);
      });
    }

    function render(payload) {
      var dept = deptSelect.value;
      var service = queue.SERVICES[dept];
      var serving = queue.servingNow(dept);
      var waiting = queue.waitingList(dept);
      var stats = getStats(dept, payload && payload.state);

      if (servingDeptLabel && service) {
        servingDeptLabel.textContent = service.name + " (" + dept + ")";
      }

      renderServing(serving);
      renderWaitingList(waiting);

      statWaitingEl.textContent = String(stats.waiting);
      statSeenEl.textContent = String(stats.seen);
      statMissedEl.textContent = String(stats.missed);

      var hasServing = Boolean(serving);
      var hasWaiting = waiting.length > 0;

      btnCallNext.disabled = hasServing || !hasWaiting;
      btnCallAgain.disabled = !hasServing;
      btnMarkDone.disabled = !hasServing;
      btnNoShow.disabled = !hasServing;
      btnClearAll.disabled = stats.totalAll === 0;
    }

    function openConfirmDialog(options) {
      if (!confirmBackdrop || !confirmDialog) {
        return;
      }
      lastFocusedElement = document.activeElement;
      confirmTitle.textContent = options.title;
      confirmMessage.textContent = options.message;
      confirmOkBtn.textContent = options.confirmLabel || "Confirm";
      pendingConfirmAction = options.onConfirm;
      confirmBackdrop.hidden = false;
      confirmCancelBtn.focus();
    }

    function closeConfirmDialog() {
      if (!confirmBackdrop) {
        return;
      }
      confirmBackdrop.hidden = true;
      pendingConfirmAction = null;
      if (lastFocusedElement && typeof lastFocusedElement.focus === "function") {
        lastFocusedElement.focus();
      }
      lastFocusedElement = null;
    }

    function speakToken(token, service) {
      var text = buildAnnouncementText(token, service ? service.name : token.dept);
      try {
        if (globalScope.speechSynthesis && typeof globalScope.speechSynthesis.speak === "function") {
          if (typeof globalScope.speechSynthesis.cancel === "function") {
            globalScope.speechSynthesis.cancel();
          }
          var utterance = typeof globalScope.SpeechSynthesisUtterance === "function"
            ? new globalScope.SpeechSynthesisUtterance(text)
            : { text: text };
          globalScope.speechSynthesis.speak(utterance);
          announce(text);
          return true;
        }
      } catch (err) {
        // Fall back to polite screen-reader announcement when speech fails.
      }
      announce(text);
      return false;
    }

    deptSelect.value = loadSavedDept();

    deptSelect.addEventListener("change", function () {
      var dept = deptSelect.value;
      saveDept(dept);
      render();
      var service = queue.SERVICES[dept];
      announce("Switched to " + (service ? service.name : dept) + " counter.");
    });

    btnCallNext.addEventListener("click", function () {
      var dept = deptSelect.value;
      var called = queue.callNext(dept);
      if (called) {
        var service = queue.SERVICES[dept];
        announce(
          "Now serving " + called.code + " for " + (service ? service.name : dept) + "."
        );
      }
    });

    btnCallAgain.addEventListener("click", function () {
      var dept = deptSelect.value;
      var serving = queue.servingNow(dept);
      if (!serving) {
        return;
      }
      speakToken(serving, queue.SERVICES[dept]);
    });

    btnMarkDone.addEventListener("click", function () {
      var dept = deptSelect.value;
      var finished = queue.markDone(dept);
      if (finished) {
        announce("Marked " + finished.code + " as done.");
      }
    });

    btnNoShow.addEventListener("click", function () {
      var dept = deptSelect.value;
      var serving = queue.servingNow(dept);
      if (!serving) {
        return;
      }
      openConfirmDialog({
        title: "Mark patient as no show?",
        message: "Token " + serving.code + " (" + (serving.name || "Patient") + ") will be marked as missed and removed from the counter.",
        confirmLabel: "Mark No show",
        onConfirm: function () {
          var missed = queue.markNoShow(dept);
          if (missed) {
            announce("Marked " + missed.code + " as no show.");
          }
        }
      });
    });

    btnClearAll.addEventListener("click", function () {
      openConfirmDialog({
        title: "Clear all tokens?",
        message: "This will permanently remove all waiting, serving, completed, and missed tokens across every service.",
        confirmLabel: "Clear all tokens",
        onConfirm: function () {
          try {
            globalScope.localStorage.removeItem(queue.STORAGE_KEY);
          } catch (err) {
            // Ignore storage errors in restricted contexts.
          }
          render();
          announce("All tokens cleared.");
        }
      });
    });

    if (confirmCancelBtn && confirmOkBtn && confirmBackdrop) {
      confirmCancelBtn.addEventListener("click", closeConfirmDialog);

      confirmOkBtn.addEventListener("click", function () {
        var action = pendingConfirmAction;
        closeConfirmDialog();
        if (typeof action === "function") {
          action();
        }
      });

      confirmBackdrop.addEventListener("click", function (event) {
        if (event.target === confirmBackdrop) {
          closeConfirmDialog();
        }
      });

      document.addEventListener("keydown", function (event) {
        if (confirmBackdrop.hidden) {
          return;
        }
        if (event.key === "Escape") {
          event.preventDefault();
          closeConfirmDialog();
          return;
        }
        if (event.key === "Tab") {
          if (event.shiftKey && document.activeElement === confirmCancelBtn) {
            event.preventDefault();
            confirmOkBtn.focus();
          } else if (!event.shiftKey && document.activeElement === confirmOkBtn) {
            event.preventDefault();
            confirmCancelBtn.focus();
          }
        }
      });
    }

    queue.subscribe(function (payload) {
      render(payload);
    });

    render();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initStaffPage);
    } else {
      initStaffPage();
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = {
      formatSpokenCode: formatSpokenCode,
      buildAnnouncementText: buildAnnouncementText
    };
  }
})(typeof window !== "undefined" ? window : globalThis);

