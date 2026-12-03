(function () {
  "use strict";

  var STORAGE_KEY = "hqms-large-text";
  var root = document.documentElement;
  var toggleBtn = document.getElementById("text-size-toggle");
  var portalCards = Array.prototype.slice.call(document.querySelectorAll(".portal-card"));

  function applyTextSize(enabled) {
    root.classList.toggle("large-text", enabled);
    if (toggleBtn) {
      toggleBtn.setAttribute("aria-pressed", String(enabled));
      toggleBtn.textContent = enabled ? "Large Text: On" : "Large Text: Off";
    }
  }

  function loadTextPreference() {
    try {
      return window.localStorage.getItem(STORAGE_KEY) === "true";
    } catch (err) {
      return false;
    }
  }

  function saveTextPreference(enabled) {
    try {
      window.localStorage.setItem(STORAGE_KEY, String(enabled));
    } catch (err) {
      // Ignore storage errors in restricted browsing contexts.
    }
  }

  applyTextSize(loadTextPreference());

  if (toggleBtn) {
    toggleBtn.addEventListener("click", function () {
      var nextState = !root.classList.contains("large-text");
      applyTextSize(nextState);
      saveTextPreference(nextState);
    });
  }

  // Optional arrow-key navigation across the entry cards in addition to Tab.
  portalCards.forEach(function (card, index) {
    card.addEventListener("keydown", function (event) {
      var targetIndex = -1;

      if (event.key === "ArrowRight" || event.key === "ArrowDown") {
        targetIndex = (index + 1) % portalCards.length;
      } else if (event.key === "ArrowLeft" || event.key === "ArrowUp") {
        targetIndex = (index - 1 + portalCards.length) % portalCards.length;
      } else if (event.key === "Home") {
        targetIndex = 0;
      } else if (event.key === "End") {
        targetIndex = portalCards.length - 1;
      }

      if (targetIndex !== -1) {
        event.preventDefault();
        portalCards[targetIndex].focus();
      }
    });
  });

  // Render live queue snapshot on subpages that include queue.js and #queue-live-status.
  var liveStatusEl = document.getElementById("queue-live-status");
  if (liveStatusEl && window.HCQueue) {
    var renderLiveStatus = function () {
      var services = window.HCQueue.SERVICES;
      var deptCodes = Object.keys(services);
      liveStatusEl.textContent = "";

      var heading = document.createElement("h3");
      heading.className = "live-status__heading";
      heading.textContent = "Live Queue Summary";
      liveStatusEl.appendChild(heading);

      var list = document.createElement("ul");
      list.className = "live-status__list";

      deptCodes.forEach(function (code) {
        var service = services[code];
        var serving = window.HCQueue.servingNow(code);
        var waiting = window.HCQueue.waitingList(code);

        var item = document.createElement("li");
        item.className = "live-status__item";

        var nameSpan = document.createElement("span");
        nameSpan.className = "live-status__dept";
        nameSpan.textContent = service.name + " (" + code + ")";

        var metaSpan = document.createElement("span");
        metaSpan.className = "live-status__meta";
        metaSpan.textContent =
          "Serving: " + (serving ? serving.code : "None") +
          " · Waiting: " + waiting.length;

        item.appendChild(nameSpan);
        item.appendChild(metaSpan);
        list.appendChild(item);
      });

      liveStatusEl.appendChild(list);
    };

    renderLiveStatus();
    window.HCQueue.subscribe(renderLiveStatus);
  }
})();

