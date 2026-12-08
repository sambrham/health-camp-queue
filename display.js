(function (globalScope) {
  "use strict";

  var REFRESH_INTERVAL_MS = 30000;
  var PULSE_DURATION_MS = 2200;

  function after(valueOrPromise, onDone) {
    if (valueOrPromise && typeof valueOrPromise.then === "function") {
      return valueOrPromise.then(onDone, function () {});
    }
    return onDone(valueOrPromise);
  }

  function formatClockTime(date) {
    return date.toLocaleTimeString([], {
      hour: "2-digit",
      minute: "2-digit",
      second: "2-digit"
    });
  }

  function initDisplayPage() {
    var queue = globalScope.HCQueue;
    if (!queue) {
      return;
    }

    var gridEl = document.getElementById("display-grid");
    var currentTimeEl = document.getElementById("current-time");
    var lastUpdatedEl = document.getElementById("last-updated");
    var announcerEl = document.getElementById("display-announcer");
    var fullscreenBtn = document.getElementById("fullscreen-btn");

    if (!gridEl) {
      return;
    }

    var deptCodes = Object.keys(queue.SERVICES);
    var cardRefs = {};
    var prevServingCodes = {};
    var pulseTimers = {};
    var hasInitialized = false;

    function announce(message) {
      if (!announcerEl || !message) {
        return;
      }
      announcerEl.textContent = "";
      globalScope.setTimeout(function () {
        announcerEl.textContent = message;
      }, 20);
    }

    function updateClock() {
      if (!currentTimeEl) {
        return;
      }
      var now = new Date();
      currentTimeEl.textContent = formatClockTime(now);
      currentTimeEl.setAttribute("datetime", now.toISOString());
    }

    function updateLastUpdated() {
      if (!lastUpdatedEl) {
        return;
      }
      var now = new Date();
      lastUpdatedEl.textContent = formatClockTime(now);
      lastUpdatedEl.setAttribute("datetime", now.toISOString());
    }

    function buildCard(dept) {
      var service = queue.SERVICES[dept];

      var card = document.createElement("article");
      card.className = "display-card display-card--" + dept.toLowerCase();
      card.setAttribute("data-dept", dept);
      card.setAttribute("aria-labelledby", "board-title-" + dept);

      var header = document.createElement("header");
      header.className = "display-card__header";

      var title = document.createElement("h2");
      title.id = "board-title-" + dept;
      title.className = "display-card__title";
      title.textContent = service.name;

      var deptBadge = document.createElement("span");
      deptBadge.className = "display-card__dept";
      deptBadge.textContent = dept;

      header.appendChild(title);
      header.appendChild(deptBadge);

      var servingBox = document.createElement("div");
      servingBox.className = "display-card__serving-box";

      var servingLabel = document.createElement("p");
      servingLabel.className = "display-card__label";
      servingLabel.textContent = "Now serving";

      var servingValue = document.createElement("p");
      servingValue.className = "display-card__serving";

      servingBox.appendChild(servingLabel);
      servingBox.appendChild(servingValue);

      var footer = document.createElement("div");
      footer.className = "display-card__footer";

      var nextWrap = document.createElement("div");
      nextWrap.className = "display-card__next-wrap";

      var nextLabel = document.createElement("p");
      nextLabel.className = "display-card__label";
      nextLabel.textContent = "Next up";

      var nextList = document.createElement("ul");
      nextList.className = "display-next-list";

      nextWrap.appendChild(nextLabel);
      nextWrap.appendChild(nextList);

      var waitingCountEl = document.createElement("p");
      waitingCountEl.className = "display-card__waiting-count";

      footer.appendChild(nextWrap);
      footer.appendChild(waitingCountEl);

      card.appendChild(header);
      card.appendChild(servingBox);
      card.appendChild(footer);
      gridEl.appendChild(card);

      cardRefs[dept] = {
        card: card,
        servingValue: servingValue,
        nextList: nextList,
        waitingCountEl: waitingCountEl
      };
      prevServingCodes[dept] = null;
    }

    function triggerCardPulse(dept) {
      var refs = cardRefs[dept];
      if (!refs) {
        return;
      }
      if (pulseTimers[dept]) {
        globalScope.clearTimeout(pulseTimers[dept]);
      }
      refs.card.classList.remove("display-card--pulse");
      // Force reflow so consecutive token calls retrigger the pulse animation.
      void refs.card.offsetWidth;
      refs.card.classList.add("display-card--pulse");

      pulseTimers[dept] = globalScope.setTimeout(function () {
        refs.card.classList.remove("display-card--pulse");
        pulseTimers[dept] = null;
      }, PULSE_DURATION_MS);
    }

    function applyBoardData(board, payload) {
      if (!board || !Array.isArray(board.services)) {
        return;
      }
      var newlyCalledAnnouncements = [];

      board.services.forEach(function (svc) {
        var dept = svc.dept;
        var refs = cardRefs[dept];
        if (!refs) {
          return;
        }
        var nextCode = svc.servingCode || null;
        var prevCode = prevServingCodes[dept];

        if (nextCode) {
          refs.servingValue.textContent = nextCode;
          refs.servingValue.classList.remove("display-card__serving--free");
        } else {
          refs.servingValue.textContent = "Counter is free";
          refs.servingValue.classList.add("display-card__serving--free");
        }

        var isCallAgain = Boolean(
          payload &&
          payload.action === "callAgain" &&
          payload.dept === dept &&
          nextCode
        );

        if (hasInitialized && nextCode && (nextCode !== prevCode || isCallAgain)) {
          triggerCardPulse(dept);
          newlyCalledAnnouncements.push(
            "Now serving " + nextCode + " at " + svc.name + "."
          );
        }
        prevServingCodes[dept] = nextCode;

        refs.nextList.textContent = "";
        var nextThree = (svc.nextUpCodes || []).slice(0, 3);
        if (nextThree.length === 0) {
          var emptyLi = document.createElement("li");
          emptyLi.className = "display-next-empty";
          emptyLi.textContent = "None waiting";
          refs.nextList.appendChild(emptyLi);
        } else {
          nextThree.forEach(function (code) {
            var li = document.createElement("li");
            li.className = "display-next-pill";
            li.textContent = code;
            refs.nextList.appendChild(li);
          });
        }

        var count = Number(svc.waitingCount) || 0;
        refs.waitingCountEl.textContent =
          count === 1 ? "1 waiting" : count + " waiting";
      });

      updateLastUpdated();

      if (newlyCalledAnnouncements.length > 0) {
        announce(newlyCalledAnnouncements.join(" "));
      }

      hasInitialized = true;
    }

    function renderBoard(payload) {
      after(queue.getBoard(), function (board) {
        applyBoardData(board, payload);
      });
    }

    function isFullscreen() {
      return Boolean(document.fullscreenElement || document.webkitFullscreenElement);
    }

    function syncFullscreenButton() {
      if (!fullscreenBtn) {
        return;
      }
      var active = isFullscreen();
      fullscreenBtn.textContent = active ? "Exit full screen" : "Full screen";
      fullscreenBtn.setAttribute("aria-pressed", String(active));
    }

    if (fullscreenBtn) {
      var rootEl = document.documentElement;
      var canFullscreen = Boolean(
        rootEl.requestFullscreen || rootEl.webkitRequestFullscreen
      );
      if (!canFullscreen) {
        fullscreenBtn.disabled = true;
        fullscreenBtn.title = "Full screen is not supported in this browser";
      }

      fullscreenBtn.addEventListener("click", function () {
        try {
          if (isFullscreen()) {
            var exitFn = document.exitFullscreen || document.webkitExitFullscreen;
            if (exitFn) {
              Promise.resolve(exitFn.call(document)).catch(function () {});
            }
          } else {
            var reqFn = rootEl.requestFullscreen || rootEl.webkitRequestFullscreen;
            if (reqFn) {
              Promise.resolve(reqFn.call(rootEl)).catch(function () {});
            }
          }
        } catch (err) {
          // Ignore fullscreen errors in restricted contexts.
        }
      });

      document.addEventListener("fullscreenchange", syncFullscreenButton);
      document.addEventListener("webkitfullscreenchange", syncFullscreenButton);
      syncFullscreenButton();
    }

    deptCodes.forEach(buildCard);
    updateClock();
    renderBoard();

    queue.subscribe(function (payload) {
      renderBoard(payload);
    });

    globalScope.setInterval(updateClock, 1000);
    globalScope.setInterval(function () {
      renderBoard();
    }, REFRESH_INTERVAL_MS);
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initDisplayPage);
    } else {
      initDisplayPage();
    }
  }
})(typeof window !== "undefined" ? window : globalThis);
