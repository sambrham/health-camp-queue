(function (globalScope) {
  "use strict";

  var DEPT_STORAGE_KEY = "hcq.staff.dept";

  function after(valueOrPromise, onDone, onError) {
    if (valueOrPromise && typeof valueOrPromise.then === "function") {
      return valueOrPromise.then(onDone, onError);
    }
    return onDone(valueOrPromise);
  }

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

  function formatAvgWait(avgWaitMinutes) {
    if (avgWaitMinutes === null || avgWaitMinutes === undefined) {
      return "—";
    }
    return avgWaitMinutes + " min";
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

    var pinPanel = document.getElementById("staff-pin-panel");
    var pinForm = document.getElementById("staff-pin-form");
    var pinInput = document.getElementById("staff-pin-input");
    var pinError = document.getElementById("staff-pin-error");
    var btnLockStaff = document.getElementById("btn-lock-staff");

    var btnCallNext = document.getElementById("btn-call-next");
    var btnCallAgain = document.getElementById("btn-call-again");
    var btnMarkDone = document.getElementById("btn-mark-done");
    var btnNoShow = document.getElementById("btn-no-show");
    var btnClearAll = document.getElementById("btn-clear-all");
    var btnExportCsv = document.getElementById("btn-export-csv");

    var waitingListEl = document.getElementById("waiting-list");
    var waitingEmptyEl = document.getElementById("waiting-empty");
    var waitingCountPill = document.getElementById("waiting-count-pill");

    var statWaitingEl = document.getElementById("stat-waiting");
    var statSeenEl = document.getElementById("stat-seen");
    var statMissedEl = document.getElementById("stat-missed");

    var summaryLockedNote = document.getElementById("summary-locked-note");
    var summaryTableWrap = document.getElementById("summary-table-wrap");
    var summaryTbody = document.getElementById("summary-tbody");
    var summaryTfoot = document.getElementById("summary-tfoot");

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
    var lastServingToken = null;
    var serverConfigError = false;

    function isLocked() {
      return queue.isServerMode() && !queue.getStaffPin();
    }

    function setPinError(message) {
      if (pinError) {
        pinError.textContent = message || "";
      }
      if (pinInput) {
        if (message) {
          pinInput.setAttribute("aria-invalid", "true");
        } else {
          pinInput.removeAttribute("aria-invalid");
        }
      }
    }

    function syncLockUI() {
      var serverMode = queue.isServerMode();
      var locked = isLocked();
      if (pinPanel) {
        pinPanel.hidden = !serverMode || !locked;
      }
      if (btnLockStaff) {
        btnLockStaff.hidden = !serverMode || locked;
      }
      if (summaryLockedNote && summaryTableWrap) {
        summaryLockedNote.hidden = !serverMode || !locked;
        summaryTableWrap.hidden = serverMode && locked;
      }
      if (btnExportCsv && serverMode && locked) {
        btnExportCsv.disabled = true;
      }
    }

    function handleAuthError(err) {
      if (!err) return;
      if (err.status === 401) {
        queue.setStaffPin("");
        syncLockUI();
        setPinError(err.message || "Invalid or missing staff PIN.");
        if (pinInput) {
          pinInput.focus();
        }
        return;
      }
      if (err.status === 503) {
        serverConfigError = true;
        queue.setStaffPin("");
        syncLockUI();
        setPinError(err.message || "STAFF_PIN is not configured on the server.");
        return;
      }
      announce(err.message || "Action failed.");
    }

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

    function renderSummaryRow(parentEl, label, rowData, isTotal) {
      var tr = document.createElement("tr");
      if (isTotal) {
        tr.className = "summary-total-row";
      }

      var cells = [
        label,
        String(rowData.issued),
        String(rowData.seen),
        String(rowData.missed),
        String(rowData.waiting),
        formatAvgWait(rowData.avgWaitMinutes)
      ];

      cells.forEach(function (text, idx) {
        var cell = document.createElement(idx === 0 ? "th" : "td");
        if (idx === 0) {
          cell.setAttribute("scope", "row");
        }
        cell.textContent = text;
        tr.appendChild(cell);
      });

      parentEl.appendChild(tr);
    }

    function renderSummary() {
      if (!summaryTbody || !summaryTfoot) {
        return;
      }
      if (isLocked()) {
        summaryTbody.textContent = "";
        summaryTfoot.textContent = "";
        return;
      }

      after(
        queue.getSummary(),
        function (summary) {
          if (!summary || !Array.isArray(summary.services)) {
            return;
          }
          summaryTbody.textContent = "";
          summaryTfoot.textContent = "";

          summary.services.forEach(function (svc) {
            renderSummaryRow(summaryTbody, svc.name + " (" + svc.dept + ")", svc, false);
          });
          if (summary.totals) {
            renderSummaryRow(summaryTfoot, "Total", summary.totals, true);
          }

          if (btnExportCsv) {
            btnExportCsv.disabled = isLocked() || !summary.totals || summary.totals.issued === 0;
          }
        },
        handleAuthError
      );
    }

    function applyQueueData(queueData) {
      if (!queueData) {
        return;
      }
      var dept = queueData.dept;
      var service = queueData.service || queue.SERVICES[dept];
      var serving = queueData.serving || null;
      var waiting = queueData.waiting || [];
      var stats = queueData.stats || { waiting: 0, seen: 0, missed: 0 };

      lastServingToken = serving;

      if (servingDeptLabel && service) {
        servingDeptLabel.textContent = service.name + " (" + dept + ")";
      }

      renderServing(serving);
      renderWaitingList(waiting);

      statWaitingEl.textContent = String(stats.waiting);
      statSeenEl.textContent = String(stats.seen);
      statMissedEl.textContent = String(stats.missed);

      var locked = isLocked() || serverConfigError;
      var hasServing = Boolean(serving);
      var hasWaiting = waiting.length > 0;

      btnCallNext.disabled = locked || hasServing || !hasWaiting;
      btnCallAgain.disabled = locked || !hasServing;
      btnMarkDone.disabled = locked || !hasServing;
      btnNoShow.disabled = locked || !hasServing;

      if (typeof stats.totalAll === "number") {
        btnClearAll.disabled = locked || stats.totalAll === 0;
      } else {
        btnClearAll.disabled = locked;
      }
    }

    function render() {
      syncLockUI();
      var dept = deptSelect.value;
      after(
        queue.getQueue(dept),
        function (queueData) {
          applyQueueData(queueData);
          renderSummary();
        },
        function () {}
      );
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

    if (pinForm && pinInput) {
      pinInput.addEventListener("input", function () {
        if (pinInput.value.trim()) {
          setPinError("");
        }
      });

      pinForm.addEventListener("submit", function (event) {
        event.preventDefault();
        setPinError("");
        var entered = pinInput.value.trim();
        if (!entered) {
          setPinError("Please enter the staff PIN.");
          pinInput.focus();
          return;
        }

        after(
          queue.verifyPin(entered),
          function () {
            serverConfigError = false;
            pinForm.reset();
            syncLockUI();
            render();
            announce("Staff counter unlocked.");
          },
          function (err) {
            setPinError(err && err.message ? err.message : "Invalid staff PIN.");
            pinInput.focus();
          }
        );
      });
    }

    if (btnLockStaff) {
      btnLockStaff.addEventListener("click", function () {
        queue.setStaffPin("");
        syncLockUI();
        render();
        announce("Staff counter locked.");
        if (pinInput) {
          pinInput.focus();
        }
      });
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
      after(
        queue.callNext(dept),
        function (called) {
          if (called) {
            var service = queue.SERVICES[dept];
            announce(
              "Now serving " + called.code + " for " + (service ? service.name : dept) + "."
            );
          }
        },
        handleAuthError
      );
    });

    btnCallAgain.addEventListener("click", function () {
      var dept = deptSelect.value;
      after(
        queue.callAgain(dept),
        function (serving) {
          if (!serving) {
            return;
          }
          speakToken(serving, queue.SERVICES[dept]);
        },
        handleAuthError
      );
    });

    btnMarkDone.addEventListener("click", function () {
      var dept = deptSelect.value;
      after(
        queue.markDone(dept),
        function (finished) {
          if (finished) {
            announce("Marked " + finished.code + " as done.");
          }
        },
        handleAuthError
      );
    });

    btnNoShow.addEventListener("click", function () {
      var dept = deptSelect.value;
      if (!lastServingToken) {
        return;
      }
      openConfirmDialog({
        title: "Mark patient as no show?",
        message: "Token " + lastServingToken.code + " (" + (lastServingToken.name || "Patient") + ") will be marked as missed and removed from the counter.",
        confirmLabel: "Mark No show",
        onConfirm: function () {
          after(
            queue.markNoShow(dept),
            function (missed) {
              if (missed) {
                announce("Marked " + missed.code + " as no show.");
              }
            },
            handleAuthError
          );
        }
      });
    });

    btnClearAll.addEventListener("click", function () {
      openConfirmDialog({
        title: "Clear all tokens?",
        message: "This will permanently remove all waiting, serving, completed, and missed tokens across every service.",
        confirmLabel: "Clear all tokens",
        onConfirm: function () {
          after(
            queue.clearAll(),
            function () {
              render();
              announce("All tokens cleared.");
            },
            handleAuthError
          );
        }
      });
    });

    if (btnExportCsv) {
      btnExportCsv.addEventListener("click", function () {
        after(
          queue.exportCsv(),
          function (csvContent) {
            var blob = new Blob([csvContent], { type: "text/csv;charset=utf-8;" });
            var url = URL.createObjectURL(blob);
            var link = document.createElement("a");
            link.href = url;
            link.download = "camp-queue-summary.csv";
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
            globalScope.setTimeout(function () {
              URL.revokeObjectURL(url);
            }, 1000);
            announce("Exported camp summary CSV.");
          },
          handleAuthError
        );
      });
    }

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

    queue.subscribe(function () {
      render();
    });

    if (typeof queue.onConnectionChange === "function") {
      queue.onConnectionChange(function () {
        render();
      });
    }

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
