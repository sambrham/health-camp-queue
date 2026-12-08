(function (globalScope) {
  "use strict";

  var STATUS_META = {
    waiting: { label: "Waiting", className: "status-badge--waiting" },
    serving: { label: "Your turn", className: "status-badge--serving" },
    done: { label: "Done", className: "status-badge--done" },
    "no-show": { label: "Missed", className: "status-badge--missed" }
  };

  function after(valueOrPromise, onDone, onError) {
    if (valueOrPromise && typeof valueOrPromise.then === "function") {
      return valueOrPromise.then(onDone, onError);
    }
    return onDone(valueOrPromise);
  }

  function normalizeTokenCode(raw) {
    if (typeof raw !== "string") {
      return null;
    }
    var match = /^\s*([GEDP])\s*[-\s]*0*(\d{1,4})\s*$/i.exec(raw);
    if (!match) {
      return null;
    }
    var num = Number(match[2]);
    if (!Number.isFinite(num) || num < 1) {
      return null;
    }
    var dept = match[1].toUpperCase();
    var padded = num < 1000 ? String(num).padStart(3, "0") : String(num);
    return dept + "-" + padded;
  }

  function isValidPhone(raw) {
    var trimmed = raw.trim();
    if (!trimmed) {
      return true;
    }
    if (!/^[+\d\s()-]+$/.test(trimmed)) {
      return false;
    }
    var digits = trimmed.replace(/\D/g, "");
    return digits.length >= 7 && digits.length <= 15;
  }

  function initTokenPage() {
    var queue = globalScope.HCQueue;
    if (!queue) {
      return;
    }

    var tokenForm = document.getElementById("token-form");
    var nameInput = document.getElementById("patient-name");
    var phoneInput = document.getElementById("patient-phone");
    var deptSelect = document.getElementById("service-dept");
    var walkinRadio = document.getElementById("visit-walkin");
    var appointmentRadio = document.getElementById("visit-appointment");
    var appointmentGroup = document.getElementById("appointment-time-group");
    var slotInput = document.getElementById("appointment-slot");
    var priorityCheckbox = document.getElementById("priority-flag");

    var nameError = document.getElementById("patient-name-error");
    var phoneError = document.getElementById("patient-phone-error");
    var deptError = document.getElementById("service-dept-error");
    var slotError = document.getElementById("appointment-slot-error");

    var lookupForm = document.getElementById("lookup-form");
    var lookupInput = document.getElementById("lookup-code");
    var lookupError = document.getElementById("lookup-code-error");

    var ticketSection = document.getElementById("ticket-section");
    var ticketHeading = document.getElementById("ticket-heading");
    var ticketService = document.getElementById("ticket-service");
    var ticketStatus = document.getElementById("ticket-status");
    var ticketCode = document.getElementById("ticket-code");
    var ticketName = document.getElementById("ticket-name");
    var ticketVisitType = document.getElementById("ticket-visit-type");
    var ticketPosition = document.getElementById("ticket-position");
    var ticketWait = document.getElementById("ticket-wait");
    var printBtn = document.getElementById("print-ticket-btn");

    if (!tokenForm || !lookupForm || !ticketSection) {
      return;
    }

    var activeTokenCode = null;

    function setFieldError(inputEl, errorEl, message) {
      if (errorEl) {
        errorEl.textContent = message || "";
      }
      if (inputEl) {
        if (message) {
          inputEl.setAttribute("aria-invalid", "true");
        } else {
          inputEl.removeAttribute("aria-invalid");
        }
      }
    }

    function clearFormErrors() {
      setFieldError(nameInput, nameError, "");
      setFieldError(phoneInput, phoneError, "");
      setFieldError(deptSelect, deptError, "");
      setFieldError(slotInput, slotError, "");
    }

    function syncVisitTypeUI() {
      var isAppointment = Boolean(appointmentRadio && appointmentRadio.checked);
      appointmentGroup.hidden = !isAppointment;
      slotInput.required = isAppointment;
      if (!isAppointment) {
        slotInput.value = "";
        setFieldError(slotInput, slotError, "");
      }
    }

    function formatVisitType(token) {
      var base = token.type === "appointment"
        ? "Appointment (" + (token.slot || "scheduled") + ")"
        : "Walk-in";
      return token.priority ? base + " · Priority" : base;
    }

    function applyTicketDOM(token, position, waitingCount, waitMinutes) {
      activeTokenCode = token.code;

      var serviceInfo = queue.SERVICES[token.dept];
      var statusMeta = STATUS_META[token.status] || STATUS_META.waiting;

      ticketService.textContent = serviceInfo
        ? serviceInfo.name + " (" + token.dept + ")"
        : token.dept;
      ticketCode.textContent = token.code;
      ticketName.textContent = token.name || "Patient";
      ticketVisitType.textContent = formatVisitType(token);

      ticketStatus.textContent = statusMeta.label;
      ticketStatus.className = "status-badge " + statusMeta.className;

      if (token.status === "waiting") {
        ticketPosition.textContent = position
          ? "#" + position + " of " + waitingCount + " waiting"
          : "Waiting";

        ticketWait.textContent = waitMinutes === 0
          ? "0 min (next up)"
          : waitMinutes + " min";
      } else if (token.status === "serving") {
        ticketPosition.textContent = "Now at counter";
        ticketWait.textContent = "0 min (Your turn)";
      } else if (token.status === "done") {
        ticketPosition.textContent = "Visit completed";
        ticketWait.textContent = "—";
      } else {
        ticketPosition.textContent = "Marked missed";
        ticketWait.textContent = "—";
      }

      ticketSection.hidden = false;
    }

    function renderTicket(token) {
      if (!token) {
        return;
      }
      if (token.status !== "waiting") {
        applyTicketDOM(token, null, 0, 0);
        return;
      }
      after(queue.getTokenDetails(token.code), function (details) {
        if (!details || !details.token) {
          applyTicketDOM(token, null, 0, 0);
          return;
        }
        applyTicketDOM(
          details.token,
          details.position,
          details.waitingCount,
          details.estimatedWait
        );
      });
    }

    if (walkinRadio) {
      walkinRadio.addEventListener("change", syncVisitTypeUI);
    }
    if (appointmentRadio) {
      appointmentRadio.addEventListener("change", syncVisitTypeUI);
    }

    nameInput.addEventListener("input", function () {
      if (nameInput.value.trim()) {
        setFieldError(nameInput, nameError, "");
      }
    });

    phoneInput.addEventListener("input", function () {
      if (isValidPhone(phoneInput.value)) {
        setFieldError(phoneInput, phoneError, "");
      }
    });

    deptSelect.addEventListener("change", function () {
      if (deptSelect.value) {
        setFieldError(deptSelect, deptError, "");
      }
    });

    slotInput.addEventListener("input", function () {
      if (slotInput.value.trim()) {
        setFieldError(slotInput, slotError, "");
      }
    });

    lookupInput.addEventListener("input", function () {
      if (lookupInput.value.trim()) {
        setFieldError(lookupInput, lookupError, "");
      }
    });

    function mapErrorField(field, visitType) {
      if (field === "name") return { input: nameInput, error: nameError };
      if (field === "phone") return { input: phoneInput, error: phoneError };
      if (field === "slot") return { input: slotInput, error: slotError };
      if (visitType === "appointment" && !slotInput.value.trim()) {
        return { input: slotInput, error: slotError };
      }
      return { input: deptSelect, error: deptError };
    }

    tokenForm.addEventListener("submit", function (event) {
      event.preventDefault();
      clearFormErrors();

      var name = nameInput.value.trim();
      var phone = phoneInput.value.trim();
      var dept = deptSelect.value;
      var visitType = appointmentRadio && appointmentRadio.checked ? "appointment" : "walk-in";
      var slot = slotInput.value.trim();
      var priority = Boolean(priorityCheckbox && priorityCheckbox.checked);

      var firstInvalid = null;

      if (name.length < 2 || name.length > 80) {
        setFieldError(
          nameInput,
          nameError,
          name ? "Patient name must be between 2 and 80 characters." : "Please enter the patient's name."
        );
        firstInvalid = firstInvalid || nameInput;
      }

      if (!isValidPhone(phone)) {
        setFieldError(
          phoneInput,
          phoneError,
          "Enter a valid phone number (7 to 15 digits) or leave this blank."
        );
        firstInvalid = firstInvalid || phoneInput;
      }

      if (!dept || !queue.SERVICES[dept]) {
        setFieldError(deptSelect, deptError, "Please choose a service.");
        firstInvalid = firstInvalid || deptSelect;
      }

      if (visitType === "appointment" && !/^\d{1,2}:\d{2}$/.test(slot)) {
        setFieldError(slotInput, slotError, "Please select an appointment time.");
        firstInvalid = firstInvalid || slotInput;
      }

      if (firstInvalid) {
        firstInvalid.focus();
        return;
      }

      try {
        after(
          queue.issueToken({
            name: name,
            phone: phone,
            dept: dept,
            type: visitType,
            slot: visitType === "appointment" ? slot : null,
            priority: priority
          }),
          function (issued) {
            renderTicket(issued);
            tokenForm.reset();
            syncVisitTypeUI();
            if (ticketHeading) {
              ticketHeading.focus();
            }
          },
          function (err) {
            var target = mapErrorField(err && err.field, visitType);
            setFieldError(
              target.input,
              target.error,
              err && err.message ? err.message : "Could not issue token. Please check your entries."
            );
            if (target.input) {
              target.input.focus();
            }
          }
        );
      } catch (err) {
        var target = mapErrorField(err && err.field, visitType);
        setFieldError(
          target.input,
          target.error,
          err && err.message ? err.message : "Could not issue token. Please check your entries."
        );
      }
    });

    lookupForm.addEventListener("submit", function (event) {
      event.preventDefault();
      setFieldError(lookupInput, lookupError, "");

      var raw = lookupInput.value;
      if (!raw.trim()) {
        setFieldError(lookupInput, lookupError, "Please enter a token code like G-004 or g4.");
        lookupInput.focus();
        return;
      }

      var normalized = normalizeTokenCode(raw);
      if (!normalized) {
        setFieldError(
          lookupInput,
          lookupError,
          "Invalid token format. Enter a service letter (G, E, D, P) and number, such as G-004 or g4."
        );
        lookupInput.focus();
        return;
      }

      after(
        queue.getTokenDetails(normalized),
        function (details) {
          if (!details || !details.token) {
            setFieldError(
              lookupInput,
              lookupError,
              "No token found for " + normalized + ". Please verify your token number."
            );
            lookupInput.focus();
            return;
          }

          lookupInput.value = normalized;
          applyTicketDOM(
            details.token,
            details.position,
            details.waitingCount,
            details.estimatedWait
          );
          if (ticketHeading) {
            ticketHeading.focus();
          }
        },
        function (err) {
          setFieldError(
            lookupInput,
            lookupError,
            err && err.message ? err.message : "Could not check token right now."
          );
          lookupInput.focus();
        }
      );
    });

    if (printBtn) {
      printBtn.addEventListener("click", function () {
        if (typeof globalScope.print === "function") {
          globalScope.print();
        }
      });
    }

    queue.subscribe(function () {
      if (!activeTokenCode) {
        return;
      }
      after(queue.getTokenDetails(activeTokenCode), function (details) {
        if (details && details.token) {
          applyTicketDOM(
            details.token,
            details.position,
            details.waitingCount,
            details.estimatedWait
          );
        }
      });
    });

    syncVisitTypeUI();
  }

  if (typeof document !== "undefined") {
    if (document.readyState === "loading") {
      document.addEventListener("DOMContentLoaded", initTokenPage);
    } else {
      initTokenPage();
    }
  }

  if (typeof module !== "undefined" && module.exports) {
    module.exports = { normalizeTokenCode: normalizeTokenCode, isValidPhone: isValidPhone };
  }
})(typeof window !== "undefined" ? window : globalThis);
