/* E-Bike Charge Tracker: local-time input and display are always interpreted in Asia/Manila. */
(() => {
  "use strict";

  const TIME_ZONE = "Asia/Manila";
  const SETTINGS_KEY = "ebike-charge-settings-v1";
  const HISTORY_KEY = "ebike-charge-history-v1";
  const COMPUTATIONS_KEY = "ebike-charge-computations-v1";
  const ACTIVE_KEY = "ebike-charge-active-start-v1";
  const DRAFT_KEY = "ebike-charge-draft-v1";

  const $ = (id) => document.getElementById(id);
  const ui = {
    powerInput: $("powerInput"), powerUnit: $("powerUnit"), rateInput: $("rateInput"),
    startInput: $("startInput"), endInput: $("endInput"), plugButton: $("plugButton"),
    unplugButton: $("unplugButton"), manualSaveButton: $("manualSaveButton"), computeButton: $("computeButton"),
    appMessage: $("appMessage"), resultCard: $("resultCard"), chargingBadge: $("chargingBadge"),
    timerCard: $("timerCard"), liveTimer: $("liveTimer"), resultCost: $("resultCost"),
    resultDuration: $("resultDuration"), resultDecimalHours: $("resultDecimalHours"),
    resultKwh: $("resultKwh"), resultPeriod: $("resultPeriod"), resultSessionCount: $("resultSessionCount"),
    chargeTab: $("chargeTab"), historyTab: $("historyTab"), chargeView: $("chargeView"),
    historyView: $("historyView"), monthFilter: $("monthFilter"), summaryMonth: $("summaryMonth"),
    monthCost: $("monthCost"), monthKwh: $("monthKwh"), historyList: $("historyList"),
    computationList: $("computationList"),
    historyMessage: $("historyMessage"), exportButton: $("exportButton"), detailDialog: $("detailDialog"),
    detailEyebrow: $("detailEyebrow"), detailTitle: $("detailTitle"), detailContent: $("detailContent"), closeDialog: $("closeDialog"),
    doneButton: $("doneButton"), deleteButton: $("deleteButton")
  };
  let selectedRecordId = null;
  let selectedRecordType = "session";
  let activeStartISO = null;
  let activeSettings = null;
  let history = loadHistory();
  let computations = loadComputations();

  function readJSON(key, fallback) {
    try {
      const raw = localStorage.getItem(key);
      return raw === null ? fallback : JSON.parse(raw);
    } catch (error) {
      console.error(`Unable to read ${key} from localStorage.`, error);
      return fallback;
    }
  }

  function writeJSON(key, value) {
    try {
      localStorage.setItem(key, JSON.stringify(value));
      return true;
    } catch (error) {
      console.error(`Unable to save ${key} to localStorage.`, error);
      return false;
    }
  }

  function loadHistory() {
    const stored = readJSON(HISTORY_KEY, []);
    if (!Array.isArray(stored)) return [];
    return stored.filter((record) => record && typeof record.id === "string" &&
      typeof record.startISO === "string" && typeof record.endISO === "string" &&
      Number.isFinite(Date.parse(record.startISO)) && Number.isFinite(Date.parse(record.endISO)) &&
      ["durationMinutes", "powerKw", "ratePerKwh", "kwh", "cost"].every((key) => Number.isFinite(Number(record[key]))));
  }

  function loadComputations() {
    const stored = readJSON(COMPUTATIONS_KEY, []);
    if (!Array.isArray(stored)) return [];
    return stored.filter((record) => record && typeof record.id === "string" &&
      typeof record.startISO === "string" && typeof record.endISO === "string" &&
      Number.isFinite(Date.parse(record.startISO)) && Number.isFinite(Date.parse(record.endISO)) &&
      Array.isArray(record.sessionIds) && record.sessionIds.every((id) => typeof id === "string") &&
      ["durationMinutes", "kwh", "cost"].every((key) => Number.isFinite(Number(record[key]))));
  }

  function manilaParts(date) {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: TIME_ZONE, year: "numeric", month: "2-digit", day: "2-digit",
      hour: "2-digit", minute: "2-digit", second: "2-digit", hourCycle: "h23"
    }).formatToParts(date);
    return Object.fromEntries(parts.filter((part) => part.type !== "literal").map((part) => [part.type, Number(part.value)]));
  }

  function inputValueForDate(date) {
    const p = manilaParts(date);
    return `${p.year}-${String(p.month).padStart(2, "0")}-${String(p.day).padStart(2, "0")}T${String(p.hour).padStart(2, "0")}:${String(p.minute).padStart(2, "0")}`;
  }

  function parseManilaInput(value) {
    const match = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(value);
    if (!match) return null;
    const [, year, month, day, hour, minute] = match.map((part, index) => index === 0 ? part : Number(part));
    const wallClockMs = Date.UTC(year, month - 1, day, hour, minute);
    const represented = manilaParts(new Date(wallClockMs));
    const representedMs = Date.UTC(represented.year, represented.month - 1, represented.day, represented.hour, represented.minute, represented.second);
    const result = wallClockMs - (representedMs - wallClockMs);
    const check = manilaParts(new Date(result));
    if (check.year !== year || check.month !== month || check.day !== day || check.hour !== hour || check.minute !== minute) return null;
    return new Date(result).toISOString();
  }

  function formatDateTime(iso, options = {}) {
    return new Intl.DateTimeFormat("en-PH", {
      timeZone: TIME_ZONE, month: options.long ? "long" : "short", day: "numeric",
      year: options.year ? "numeric" : undefined, hour: "numeric", minute: "2-digit",
      hour12: true
    }).format(new Date(iso));
  }

  function formatDate(iso, year = false) {
    return new Intl.DateTimeFormat("en-US", {
      timeZone: TIME_ZONE, month: "short", day: "numeric", ...(year ? { year: "numeric" } : {})
    }).format(new Date(iso));
  }

  function periodLabel(record) {
    return `${formatDate(record.startISO, true)} – ${formatDate(record.endISO, true)}`;
  }

  function formatMoney(value) {
    return `₱${Number(value).toFixed(2)}`;
  }

  function durationLabel(minutes) {
    const wholeMinutes = Math.round(minutes);
    const hours = Math.floor(wholeMinutes / 60);
    const remainder = wholeMinutes % 60;
    return `${hours}h ${remainder}m`;
  }

  function setMessage(message, type = "error") {
    ui.appMessage.textContent = message;
    ui.appMessage.dataset.type = type;
    if (type === "success") ui.appMessage.style.color = "var(--green)";
    else ui.appMessage.style.color = "";
  }

  function settingsFromStorage() {
    const settings = readJSON(SETTINGS_KEY, {});
    if (!settings || typeof settings !== "object" || Array.isArray(settings)) return {};
    return settings;
  }

  function saveSettings() {
    const settings = {
      powerValue: ui.powerInput.value,
      powerUnit: ui.powerUnit.value,
      rate: ui.rateInput.value
    };
    if (!writeJSON(SETTINGS_KEY, settings)) setMessage("Settings could not be saved on this device. Check your browser storage permissions.");
  }

  function getPowerKw() {
    const value = Number(ui.powerInput.value);
    return ui.powerUnit.value === "W" ? value / 1000 : value;
  }

  function isValidISO(value) {
    return typeof value === "string" && Number.isFinite(Date.parse(value));
  }

  function saveDraft(startISO, endISO, settings = activeSettings) {
    if (!writeJSON(DRAFT_KEY, { startISO, endISO, settings })) {
      setMessage("Your session times could not be saved on this device. Check your browser storage permissions.");
      return false;
    }
    return true;
  }

  function currentSessionSettings() {
    const powerKw = getPowerKw();
    const ratePerKwh = Number(ui.rateInput.value);
    if (!Number.isFinite(powerKw) || powerKw <= 0 || !Number.isFinite(ratePerKwh) || ratePerKwh <= 0) return null;
    return { powerKw, ratePerKwh };
  }

  function renderTimer() {
    const active = Boolean(activeStartISO && !ui.endInput.value);
    ui.chargingBadge.hidden = !active;
    ui.timerCard.hidden = !active;
    ui.plugButton.disabled = active;
    ui.unplugButton.disabled = !active;
    if (active) {
      const elapsedSeconds = Math.max(0, Math.floor((Date.now() - Date.parse(activeStartISO)) / 1000));
      const hours = Math.floor(elapsedSeconds / 3600);
      const mins = Math.floor((elapsedSeconds % 3600) / 60);
      const secs = elapsedSeconds % 60;
      ui.liveTimer.textContent = [hours, mins, secs].map((n) => String(n).padStart(2, "0")).join(":");
    }
  }

  function createSessionRecord(startISO, endISO, settings) {
    if (!settings || !Number.isFinite(settings.powerKw) || settings.powerKw <= 0 ||
      !Number.isFinite(settings.ratePerKwh) || settings.ratePerKwh <= 0) return null;
    const durationMs = Date.parse(endISO) - Date.parse(startISO);
    if (!Number.isFinite(durationMs) || durationMs <= 0) return null;
    const durationHours = durationMs / 3_600_000;
    const durationMinutes = Math.round(durationMs / 60_000);
    const kwh = settings.powerKw * durationHours;
    return {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      startISO, endISO, durationMinutes,
      powerKw: settings.powerKw, ratePerKwh: settings.ratePerKwh, kwh,
      cost: Math.round((kwh * settings.ratePerKwh + Number.EPSILON) * 100) / 100,
      savedAt: new Date().toISOString()
    };
  }

  function saveManualSession() {
    setMessage("");
    if (activeStartISO && !ui.endInput.value) {
      setMessage("Finish the active charging session before adding a past session.");
      return;
    }
    const startISO = parseManilaInput(ui.startInput.value);
    const endISO = parseManilaInput(ui.endInput.value);
    if (!startISO || !endISO) {
      setMessage("Enter both a valid plug-in time and unplug time for the past session.");
      (!startISO ? ui.startInput : ui.endInput).focus();
      return;
    }
    const settings = currentSessionSettings();
    if (!settings) {
      setMessage("Enter a charger power and Meralco rate greater than 0 first.");
      (!Number.isFinite(getPowerKw()) || getPowerKw() <= 0 ? ui.powerInput : ui.rateInput).focus();
      return;
    }
    if (Date.parse(endISO) <= Date.parse(startISO)) {
      setMessage("Unplug time must be after plug-in time.");
      ui.endInput.focus();
      return;
    }
    const startMinute = Math.floor(Date.parse(startISO) / 60_000);
    const endMinute = Math.floor(Date.parse(endISO) / 60_000);
    if (history.some((record) =>
      Math.floor(Date.parse(record.startISO) / 60_000) === startMinute &&
      Math.floor(Date.parse(record.endISO) / 60_000) === endMinute)) {
      setMessage("A session with those plug-in and unplug times is already in preliminary history.");
      return;
    }
    const record = createSessionRecord(startISO, endISO, settings);
    const updatedHistory = [record, ...history];
    if (!writeJSON(HISTORY_KEY, updatedHistory)) {
      setMessage("The past session could not be saved. Check your browser storage permissions and try again.");
      return;
    }
    history = updatedHistory;
    writeJSON(ACTIVE_KEY, null);
    writeJSON(DRAFT_KEY, null);
    activeStartISO = null;
    activeSettings = null;
    ui.startInput.value = "";
    ui.endInput.value = "";
    ui.resultCard.hidden = true;
    renderTimer();
    renderHistory();
    setMessage("Past session saved to preliminary history.", "success");
  }

  function renderComputation(computation) {
    ui.resultCard.hidden = false;
    ui.resultCost.textContent = formatMoney(computation.cost);
    ui.resultDuration.textContent = durationLabel(computation.durationMinutes);
    ui.resultDecimalHours.textContent = `${(computation.durationMinutes / 60).toFixed(2)} hours`;
    ui.resultKwh.textContent = `${computation.kwh.toFixed(3)} kWh`;
    ui.resultPeriod.textContent = periodLabel(computation);
    ui.resultSessionCount.textContent = String(computation.sessionIds.length);
  }

  function computeChargeTotal() {
    setMessage("");
    const includedIds = new Set(computations.flatMap((record) => record.sessionIds));
    const pending = history.filter((record) => !includedIds.has(record.id))
      .sort((a, b) => Date.parse(a.startISO) - Date.parse(b.startISO));
    if (pending.length === 0) {
      setMessage("There are no new charging sessions to compute.");
      return;
    }
    const computation = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 9)}`,
      startISO: pending[0].startISO,
      endISO: pending[pending.length - 1].startISO,
      durationMinutes: pending.reduce((sum, record) => sum + Number(record.durationMinutes), 0),
      kwh: pending.reduce((sum, record) => sum + Number(record.kwh), 0),
      cost: Math.round((pending.reduce((sum, record) => sum + Number(record.cost), 0) + Number.EPSILON) * 100) / 100,
      sessionIds: pending.map((record) => record.id),
      savedAt: new Date().toISOString()
    };
    const updatedComputations = [computation, ...computations];
    if (!writeJSON(COMPUTATIONS_KEY, updatedComputations)) {
      setMessage("The total could not be saved to final history. Check your browser storage permissions and try again.");
      return;
    }
    computations = updatedComputations;
    renderComputation(computation);
    renderHistory();
    setMessage("New charging sessions computed and saved to final history.", "success");
  }

  function currentMonthValue(date = new Date()) {
    const p = manilaParts(date);
    return `${p.year}-${String(p.month).padStart(2, "0")}`;
  }

  function monthLabel(value) {
    const [year, month] = value.split("-").map(Number);
    return new Intl.DateTimeFormat("en-US", { timeZone: TIME_ZONE, month: "long", year: "numeric" })
      .format(new Date(Date.UTC(year, month - 1, 15, 12)));
  }

  function recordMonth(record) {
    const p = manilaParts(new Date(record.startISO));
    return `${p.year}-${String(p.month).padStart(2, "0")}`;
  }

  function computationOverlapsMonth(record, month) {
    const [year, monthNumber] = month.split("-").map(Number);
    const startOfMonth = Date.parse(parseManilaInput(`${month}-01T00:00`));
    const startOfNextMonth = Date.parse(parseManilaInput(
      `${monthNumber === 12 ? year + 1 : year}-${String(monthNumber === 12 ? 1 : monthNumber + 1).padStart(2, "0")}-01T00:00`
    ));
    return Date.parse(record.startISO) < startOfNextMonth && Date.parse(record.endISO) >= startOfMonth;
  }

  function renderHistory() {
    const month = ui.monthFilter.value || currentMonthValue();
    ui.summaryMonth.textContent = monthLabel(month);
    const monthRecords = history.filter((record) => recordMonth(record) === month);
    const cost = monthRecords.reduce((sum, record) => sum + Number(record.cost), 0);
    const kwh = monthRecords.reduce((sum, record) => sum + Number(record.kwh), 0);
    ui.monthCost.textContent = formatMoney(cost);
    ui.monthKwh.textContent = `${kwh.toFixed(3)} kWh`;

    const filteredComputations = computations
      .filter((record) => !ui.monthFilter.value || computationOverlapsMonth(record, ui.monthFilter.value))
      .sort((a, b) => Date.parse(b.savedAt || b.startISO) - Date.parse(a.savedAt || a.startISO));
    ui.computationList.replaceChildren();
    if (filteredComputations.length === 0) {
      renderEmptyState(ui.computationList, "No final computations this month",
        computations.length ? "Choose another month to see previous totals." : "Computed charging totals will appear here.");
    }
    for (const record of filteredComputations) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-item";
      button.setAttribute("aria-label", `Computed total from ${periodLabel(record)}, ${durationLabel(record.durationMinutes)}, ${Number(record.kwh).toFixed(3)} kilowatt-hours, ${formatMoney(record.cost)}`);
      const content = document.createElement("span");
      const dates = document.createElement("span");
      dates.className = "history-dates";
      dates.textContent = periodLabel(record);
      const amounts = document.createElement("span");
      amounts.className = "history-amounts";
      for (const text of [`${(Number(record.durationMinutes) / 60).toFixed(2)} hours`, `${Number(record.kwh).toFixed(3)} kWh`]) {
        const item = document.createElement("span");
        item.textContent = text;
        amounts.append(item);
      }
      const costText = document.createElement("span");
      costText.className = "amount-cost";
      costText.textContent = formatMoney(record.cost);
      amounts.append(costText);
      content.append(dates, amounts);
      const arrow = document.createElement("span");
      arrow.className = "history-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "›";
      button.append(content, arrow);
      button.addEventListener("click", () => openComputationDetails(record));
      ui.computationList.append(button);
    }

    const filteredRecords = history
      .filter((record) => !ui.monthFilter.value || recordMonth(record) === ui.monthFilter.value)
      .sort((a, b) => Date.parse(b.savedAt || b.startISO) - Date.parse(a.savedAt || a.startISO));
    ui.historyList.replaceChildren();
    if (filteredRecords.length === 0) {
      renderEmptyState(ui.historyList, history.length ? "No charges this month" : "No charges saved yet",
        history.length ? "Choose another month to see your past sessions." : "Unplugged charging sessions will appear here.");
    }
    for (const record of filteredRecords) {
      const button = document.createElement("button");
      button.type = "button";
      button.className = "history-item";
      button.setAttribute("aria-label", `Charge from ${formatDateTime(record.startISO)} to ${formatDateTime(record.endISO)}, ${durationLabel(record.durationMinutes)}, ${Number(record.kwh).toFixed(3)} kilowatt-hours, ${formatMoney(record.cost)}`);
      const content = document.createElement("span");
      const dates = document.createElement("span");
      dates.className = "history-dates";
      dates.textContent = `${formatDate(record.startISO)} (start) - ${formatDate(record.endISO)} (out)`;
      const amounts = document.createElement("span");
      amounts.className = "history-amounts";
      for (const text of [durationLabel(record.durationMinutes), `${Number(record.kwh).toFixed(3)} kWh`]) {
        const item = document.createElement("span");
        item.textContent = text;
        amounts.append(item);
      }
      const costText = document.createElement("span");
      costText.className = "amount-cost";
      costText.textContent = formatMoney(record.cost);
      amounts.append(costText);
      content.append(dates, amounts);
      const arrow = document.createElement("span");
      arrow.className = "history-arrow";
      arrow.setAttribute("aria-hidden", "true");
      arrow.textContent = "›";
      button.append(content, arrow);
      button.addEventListener("click", () => openDetails(record));
      ui.historyList.append(button);
    }
  }

  function renderEmptyState(list, titleText, descriptionText) {
    const empty = document.createElement("div");
    empty.className = "empty-state";
    const icon = document.createElement("span");
    icon.className = "empty-icon";
    icon.setAttribute("aria-hidden", "true");
    icon.textContent = "ϟ";
    const title = document.createElement("strong");
    title.textContent = titleText;
    const text = document.createElement("p");
    text.textContent = descriptionText;
    empty.append(icon, title, text);
    list.append(empty);
  }

  function addDetailRow(label, value, highlight = false) {
    const row = document.createElement("div");
    row.className = highlight ? "detail-row highlight" : "detail-row";
    const title = document.createElement("span");
    title.textContent = label;
    const content = document.createElement("strong");
    content.textContent = value;
    row.append(title, content);
    ui.detailContent.append(row);
  }

  function openDetails(record) {
    selectedRecordType = "session";
    selectedRecordId = record.id;
    ui.deleteButton.hidden = false;
    ui.detailEyebrow.textContent = "PRELIMINARY SESSION";
    ui.detailTitle.textContent = `${formatDate(record.startISO)} charge`;
    ui.detailContent.replaceChildren();
    addDetailRow("Total cost", formatMoney(record.cost), true);
    addDetailRow("Plugged in", formatDateTime(record.startISO, { long: true, year: true }));
    addDetailRow("Unplugged", formatDateTime(record.endISO, { long: true, year: true }));
    addDetailRow("Duration", `${durationLabel(record.durationMinutes)} · ${(Number(record.durationMinutes) / 60).toFixed(2)} hours`);
    addDetailRow("Charger power", `${Number(record.powerKw).toFixed(3)} kW`);
    addDetailRow("Rate used", `${formatMoney(record.ratePerKwh)} / kWh`);
    addDetailRow("Energy used", `${Number(record.kwh).toFixed(3)} kWh`);
    ui.detailDialog.showModal();
  }

  function openComputationDetails(record) {
    selectedRecordType = "computation";
    selectedRecordId = null;
    ui.deleteButton.hidden = true;
    ui.detailEyebrow.textContent = "FINAL COMPUTATION";
    ui.detailTitle.textContent = "Final charge total";
    ui.detailContent.replaceChildren();
    addDetailRow("Overall cost", formatMoney(record.cost), true);
    addDetailRow("Charging dates", periodLabel(record));
    addDetailRow("Total hours", `${(Number(record.durationMinutes) / 60).toFixed(2)} hours`);
    addDetailRow("Total energy", `${Number(record.kwh).toFixed(3)} kWh`);
    addDetailRow("Sessions included", String(record.sessionIds.length));
    ui.detailDialog.showModal();
  }

  function deleteSelectedRecord() {
    if (selectedRecordType !== "session" || !selectedRecordId ||
      !window.confirm("Delete this saved charging session? This cannot be undone.")) return;
    const updatedHistory = history.filter((record) => record.id !== selectedRecordId);
    if (!writeJSON(HISTORY_KEY, updatedHistory)) {
      ui.historyMessage.textContent = "This session could not be deleted. Check your browser storage permissions.";
      return;
    }
    history = updatedHistory;
    selectedRecordId = null;
    ui.detailDialog.close();
    renderHistory();
  }

  function csvCell(value) {
    const text = String(value);
    return `"${text.replace(/"/g, '""')}"`;
  }

  function exportCSV() {
    if (history.length === 0) {
      ui.historyMessage.textContent = "There are no sessions to export yet.";
      return;
    }
    const columns = ["id", "startISO", "endISO", "durationMinutes", "powerKw", "ratePerKwh", "kwh", "cost", "savedAt"];
    const orderedHistory = [...history].sort((a, b) => Date.parse(b.savedAt || b.startISO) - Date.parse(a.savedAt || a.startISO));
    const rows = [columns, ...orderedHistory.map((record) => columns.map((column) => record[column] ?? ""))];
    const csv = "\uFEFF" + rows.map((row) => row.map(csvCell).join(",")).join("\r\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `ebike-charge-history-${currentMonthValue()}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    ui.historyMessage.textContent = "";
  }

  function switchTab(tab) {
    const showHistory = tab === "history";
    ui.chargeView.hidden = showHistory;
    ui.historyView.hidden = !showHistory;
    ui.chargeView.classList.toggle("active", !showHistory);
    ui.historyView.classList.toggle("active", showHistory);
    ui.chargeTab.classList.toggle("active", !showHistory);
    ui.historyTab.classList.toggle("active", showHistory);
    ui.chargeTab.setAttribute("aria-selected", String(!showHistory));
    ui.historyTab.setAttribute("aria-selected", String(showHistory));
    if (showHistory) renderHistory();
  }

  function migrateUnpluggedDraft(draft) {
    if (!draft || typeof draft !== "object" || !isValidISO(draft.startISO) || !isValidISO(draft.endISO)) return false;
    if (history.some((record) => record.startISO === draft.startISO && record.endISO === draft.endISO)) {
      writeJSON(DRAFT_KEY, null);
      return true;
    }
    const savedSettings = draft.settings;
    const settings = savedSettings && Number.isFinite(Number(savedSettings.powerKw)) &&
      Number.isFinite(Number(savedSettings.ratePerKwh))
      ? { powerKw: Number(savedSettings.powerKw), ratePerKwh: Number(savedSettings.ratePerKwh) }
      : currentSessionSettings();
    const record = createSessionRecord(draft.startISO, draft.endISO, settings);
    if (!record) return false;
    const updatedHistory = [record, ...history];
    if (!writeJSON(HISTORY_KEY, updatedHistory)) {
      setMessage("A previous unplugged session could not be moved into history. Check your browser storage permissions.");
      return false;
    }
    history = updatedHistory;
    writeJSON(DRAFT_KEY, null);
    return true;
  }

  function initialize() {
    const settings = settingsFromStorage();
    ui.powerInput.value = settings.powerValue ?? "";
    ui.powerUnit.value = settings.powerUnit === "kW" ? "kW" : "W";
    ui.rateInput.value = settings.rate ?? "";
    ui.monthFilter.value = currentMonthValue();
    const savedDraft = readJSON(DRAFT_KEY, null);
    const migratedDraft = migrateUnpluggedDraft(savedDraft);
    if (!migratedDraft && savedDraft && typeof savedDraft === "object" && !Array.isArray(savedDraft)) {
      if (isValidISO(savedDraft.startISO)) ui.startInput.value = inputValueForDate(new Date(savedDraft.startISO));
      if (isValidISO(savedDraft.endISO)) ui.endInput.value = inputValueForDate(new Date(savedDraft.endISO));
    }
    const savedActive = readJSON(ACTIVE_KEY, null);
    const storedActiveStart = typeof savedActive === "string" ? savedActive : savedActive && savedActive.startISO;
    if (!ui.endInput.value && isValidISO(storedActiveStart)) {
      ui.startInput.value = inputValueForDate(new Date(storedActiveStart));
      activeSettings = savedActive && typeof savedActive === "object" ? savedActive.settings : null;
    }
    const restoredStart = storedActiveStart && isValidISO(storedActiveStart)
      ? storedActiveStart
      : ui.startInput.value ? parseManilaInput(ui.startInput.value) : null;
    activeStartISO = ui.endInput.value ? null : restoredStart;
    if (activeStartISO && !activeSettings) activeSettings = currentSessionSettings();
    renderTimer();
    renderHistory();
  }

  ui.powerInput.addEventListener("input", saveSettings);
  ui.powerUnit.addEventListener("change", saveSettings);
  ui.rateInput.addEventListener("input", saveSettings);
  ui.startInput.addEventListener("input", () => {
    ui.resultCard.hidden = true;
    const parsed = ui.startInput.value ? parseManilaInput(ui.startInput.value) : null;
    const end = ui.endInput.value ? parseManilaInput(ui.endInput.value) : null;
    activeStartISO = parsed && !end ? parsed : null;
    if (!activeSettings) activeSettings = currentSessionSettings();
    writeJSON(ACTIVE_KEY, activeStartISO ? { startISO: activeStartISO, settings: activeSettings } : null);
    saveDraft(parsed, end, activeSettings);
    renderTimer();
  });
  ui.endInput.addEventListener("input", () => {
    ui.resultCard.hidden = true;
    const start = ui.startInput.value ? parseManilaInput(ui.startInput.value) : null;
    const end = ui.endInput.value ? parseManilaInput(ui.endInput.value) : null;
    activeStartISO = start && !end ? start : null;
    writeJSON(ACTIVE_KEY, activeStartISO ? { startISO: activeStartISO, settings: activeSettings } : null);
    saveDraft(start, end, activeSettings);
    renderTimer();
  });
  ui.plugButton.addEventListener("click", () => {
    const settings = currentSessionSettings();
    if (!settings) {
      setMessage("Enter charger power and a Meralco rate greater than 0 before plugging in.");
      (!Number.isFinite(getPowerKw()) || getPowerKw() <= 0 ? ui.powerInput : ui.rateInput).focus();
      return;
    }
    activeStartISO = new Date().toISOString();
    activeSettings = settings;
    ui.startInput.value = inputValueForDate(new Date(activeStartISO));
    ui.endInput.value = "";
    ui.resultCard.hidden = true;
    const draftSaved = saveDraft(activeStartISO, null, activeSettings);
    if (writeJSON(ACTIVE_KEY, { startISO: activeStartISO, settings: activeSettings }) && draftSaved) setMessage("Charging timer started.", "success");
    else setMessage("The timer started, but could not be saved. Check your browser storage permissions.");
    renderTimer();
  });
  ui.unplugButton.addEventListener("click", () => {
    if (!activeStartISO) return;
    const endISO = new Date().toISOString();
    ui.endInput.value = inputValueForDate(new Date(endISO));
    if (history.some((savedRecord) => savedRecord.startISO === activeStartISO)) {
      writeJSON(ACTIVE_KEY, null);
      writeJSON(DRAFT_KEY, null);
      activeStartISO = null;
      activeSettings = null;
      ui.startInput.value = "";
      ui.endInput.value = "";
      setMessage("This charging session was already saved in preliminary history.", "success");
      renderTimer();
      return;
    }
    const record = createSessionRecord(activeStartISO, endISO, activeSettings || currentSessionSettings());
    if (!record) {
      setMessage("The unplug time was recorded, but charger power or rate is invalid. Correct the settings, then reload to retry saving the session.");
      saveDraft(activeStartISO, endISO, activeSettings);
      writeJSON(ACTIVE_KEY, null);
      activeStartISO = null;
      renderTimer();
      return;
    }
    const updatedHistory = [record, ...history];
    if (!writeJSON(HISTORY_KEY, updatedHistory)) {
      saveDraft(activeStartISO, endISO, activeSettings);
      writeJSON(ACTIVE_KEY, null);
      activeStartISO = null;
      setMessage("The session could not be saved now. Its unplugged draft was kept; reload the app to retry.");
      renderTimer();
      return;
    }
    history = updatedHistory;
    writeJSON(ACTIVE_KEY, null);
    writeJSON(DRAFT_KEY, null);
    activeStartISO = null;
    activeSettings = null;
    ui.startInput.value = "";
    ui.endInput.value = "";
    ui.resultCard.hidden = true;
    setMessage("Session saved to preliminary history. You can compute its total later.", "success");
    renderTimer();
    renderHistory();
  });
  ui.manualSaveButton.addEventListener("click", saveManualSession);
  ui.computeButton.addEventListener("click", computeChargeTotal);
  ui.chargeTab.addEventListener("click", () => switchTab("charge"));
  ui.historyTab.addEventListener("click", () => switchTab("history"));
  ui.monthFilter.addEventListener("change", renderHistory);
  ui.exportButton.addEventListener("click", exportCSV);
  ui.closeDialog.addEventListener("click", () => ui.detailDialog.close());
  ui.doneButton.addEventListener("click", () => ui.detailDialog.close());
  ui.deleteButton.addEventListener("click", deleteSelectedRecord);
  ui.detailDialog.addEventListener("click", (event) => {
    if (event.target === ui.detailDialog) ui.detailDialog.close();
  });
  window.setInterval(renderTimer, 1000);
  initialize();

  if ("serviceWorker" in navigator && location.protocol !== "file:") {
    window.addEventListener("load", () => {
      navigator.serviceWorker.register("./sw.js").catch((error) => console.error("Service worker registration failed.", error));
    });
  }
})();
