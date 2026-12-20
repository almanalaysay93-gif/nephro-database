// Appointments (C9-C13). Route #/calendar: reminders strip, Today, Up next, month grid
// (Sunday first, D-14), add/edit/cancel. Times are Asia/Manila (C11).
// Routes: #/calendar/new[?patient=id&date=iso], #/calendar/edit/:id.

import { S } from "../strings.js";
import {
  el, todayISO, fmtDate, fmtLongDate, fmtMonth, weekdayNames, weekdayIndex, monthStart, addDays, addMonths, isISODate, parseISO,
} from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { badge, field, errorSummary, pageHead, linkButton, openDialog, toast, emptyState, section } from "../ui.js";
import { activeMedicines, patientById } from "../domain.js";
import { go, queryParams, refresh, currentPathIs } from "../router.js";
import { remindersStrip } from "./shared.js";

const calUi = { selected: null, month: null };

function apptStatusBadge(status) {
  if (status === "done") return badge(S.appointments.statusDone, "neutral", "check");
  if (status === "cancelled") return badge(S.appointments.statusCancelled, "neutral", "close");
  return badge(S.appointments.statusScheduled, "ok", "schedule");
}

function daysIn(iso) {
  const { y, m } = parseISO(iso);
  return new Date(Date.UTC(y, m, 0)).getUTCDate();
}

// Keeps the day-of-month when moving between months, clamped to the target month length.
function shiftMonth(iso, n) {
  const target = addMonths(monthStart(iso), n);
  const { y, m, d } = parseISO(iso);
  const t = parseISO(target);
  const dd = Math.min(d, daysIn(target));
  return `${t.y}-${String(t.m).padStart(2, "0")}-${String(dd).padStart(2, "0")}`;
}

function setCancelled(id, status) {
  mutate((next) => {
    const a = next.appointments.find((x) => x.id === id);
    if (a) a.status = status;
  });
  if (currentPathIs("/calendar")) refresh();
}

function cancelDialog(a, p) {
  openDialog({
    title: S.appointments.cancelTitle,
    body: el("p", { text: `${p ? p.name : ""}, ${fmtDate(a.date)} ${a.time}. ${S.appointments.cancelBody}` }),
    actions: [
      { label: S.appointments.cancelKeep, variant: "secondary", safe: true },
      {
        label: S.appointments.cancelConfirm,
        variant: "destructive",
        onClick: () => {
          setCancelled(a.id, "cancelled");
          toast(S.appointments.cancelledToast, { undo: () => setCancelled(a.id, "scheduled") });
        },
      },
    ],
  });
}

function apptRow(a, state, { showDate }) {
  const p = patientById(state, a.patientId);
  const cancellable = a.status === "scheduled";
  return el("li", { class: `appt appt-${a.status}` },
    el("div", { class: "appt-main" },
      el("time", { class: "appt-time", datetime: `${a.date}T${a.time}`, text: `${showDate ? `${fmtDate(a.date)} ` : ""}${a.time}` }),
      el("a", { class: "appt-name", href: p ? `#/patient/${p.id}` : "#/patients", text: p ? p.name : S.patient.notFound }),
      a.reason ? el("span", { class: "row-meta", text: a.reason }) : null),
    el("div", { class: "appt-aside" },
      apptStatusBadge(a.status),
      cancellable ? linkButton(`#/calendar/edit/${a.id}`, S.appointments.edit, "secondary", { "aria-label": `${S.appointments.edit}: ${p ? p.name : ""} ${fmtDate(a.date)}` }) : null,
      cancellable ? el("button", {
        type: "button",
        class: "btn btn-secondary",
        "aria-label": `${S.appointments.cancel}: ${p ? p.name : ""} ${fmtDate(a.date)}`,
        onclick: () => cancelDialog(a, p),
      }, S.appointments.cancel) : null));
}

// Month grid: a table of buttons with roving tabindex and arrow-key movement.
function monthGrid(state) {
  const names = weekdayNames("short");
  const first = monthStart(calUi.month);
  const offset = weekdayIndex(first);
  const count = daysIn(first);
  const today = todayISO();
  const counts = new Map();
  for (const a of state.appointments) {
    if (a.status === "cancelled") continue;
    counts.set(a.date, (counts.get(a.date) || 0) + 1);
  }

  const grid = el("table", { class: "month-grid", role: "grid", "aria-label": S.appointments.monthLabel });
  grid.append(el("thead", null, el("tr", null, names.map((n) => el("th", { scope: "col", abbr: n, text: n.slice(0, 3) })))));
  const body = el("tbody");
  const cells = [];
  for (let i = 0; i < offset; i += 1) cells.push(null);
  for (let d = 1; d <= count; d += 1) cells.push(addDays(first, d - 1));
  while (cells.length % 7 !== 0) cells.push(null);
  for (let r = 0; r < cells.length; r += 7) {
    const tr = el("tr");
    for (const iso of cells.slice(r, r + 7)) {
      if (!iso) {
        tr.append(el("td", { class: "cal-empty" }));
        continue;
      }
      const n = counts.get(iso) || 0;
      const shown = Math.min(n, 3);
      const selected = iso === calUi.selected;
      const label = `${fmtLongDate(iso)}${n ? `, ${S.appointments.dayCount(n)}` : ""}`;
      const dots = el("span", { class: "dots", "aria-hidden": "true" });
      for (let k = 0; k < shown; k += 1) dots.append(el("span", { class: "dot" }));
      const btn = el("button", {
        type: "button",
        class: "day",
        tabindex: selected ? "0" : "-1",
        "aria-label": label,
        "aria-pressed": selected ? "true" : "false",
        "aria-current": iso === today ? "date" : undefined,
        "data-iso": iso,
        onclick: () => {
          calUi.selected = iso;
          renderArea();
          focusDay(iso);
        },
      }, el("span", { class: "day-num", "aria-hidden": "true", text: String(parseISO(iso).d) }), n ? dots : null);
      tr.append(el("td", null, btn));
    }
    body.append(tr);
  }
  grid.append(body);
  grid.addEventListener("keydown", (event) => {
    const map = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    let next = null;
    if (event.key in map) next = addDays(calUi.selected, map[event.key]);
    else if (event.key === "PageUp") next = shiftMonth(calUi.selected, -1);
    else if (event.key === "PageDown") next = shiftMonth(calUi.selected, 1);
    else if (event.key === "Home") next = addDays(calUi.selected, -weekdayIndex(calUi.selected));
    else if (event.key === "End") next = addDays(calUi.selected, 6 - weekdayIndex(calUi.selected));
    if (!next) return;
    event.preventDefault();
    calUi.selected = next;
    if (monthStart(next) !== calUi.month) calUi.month = monthStart(next);
    renderArea();
    focusDay(next);
  });
  return grid;
}

function focusDay(iso) {
  const btn = document.querySelector(`[data-iso="${iso}"]`);
  if (btn) btn.focus();
}

// Re-renders the calendar block (month + selected day) in place.
function renderArea() {
  const area = document.getElementById("cal-area");
  if (!area) return;
  area.replaceChildren(...calendarNodes(store.get()));
}

function calendarNodes(state) {
  const monthTitle = el("h2", { class: "section-title", id: "cal-month", text: fmtMonth(calUi.month) });
  const nav = el("div", { class: "month-nav" },
    el("button", { type: "button", class: "btn btn-secondary btn-icon", "aria-label": S.appointments.prevMonth, onclick: () => {
      calUi.month = shiftMonth(calUi.month, -1);
      calUi.selected = shiftMonth(calUi.selected, -1);
      renderArea();
    } }, "‹"),
    monthTitle,
    el("button", { type: "button", class: "btn btn-secondary btn-icon", "aria-label": S.appointments.nextMonth, onclick: () => {
      calUi.month = shiftMonth(calUi.month, 1);
      calUi.selected = shiftMonth(calUi.selected, 1);
      renderArea();
    } }, "›"));
  const dayAppts = state.appointments
    .filter((a) => a.date === calUi.selected)
    .sort((a, b) => (a.time < b.time ? -1 : a.time > b.time ? 1 : 0));
  const dayList = dayAppts.length
    ? el("ul", { class: "appt-list" }, dayAppts.map((a) => apptRow(a, state, { showDate: false })))
    : el("p", { class: "muted", text: S.appointments.emptyDay });
  return [
    nav,
    el("p", { class: "muted", text: S.appointments.monthLabel }),
    monthGrid(state),
    el("section", { class: "section", "aria-live": "polite", "aria-labelledby": "day-heading" },
      el("h3", { id: "day-heading", class: "section-title", text: `${S.appointments.dayListHeading}: ${fmtLongDate(calUi.selected)}` }),
      dayList),
  ];
}

export function appointmentsScreen() {
  const state = store.get();
  const today = todayISO();
  if (!calUi.month) calUi.month = monthStart(today);
  if (!calUi.selected) calUi.selected = today;

  const todays = state.appointments
    .filter((a) => a.date === today && a.status !== "cancelled")
    .sort((a, b) => (a.time < b.time ? -1 : 1));
  const upcoming = state.appointments
    .filter((a) => a.date > today && a.status === "scheduled")
    .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1))
    .slice(0, 10);

  const todaySection = section(S.appointments.todayDate(fmtDate(today)),
    todays.length
      ? el("ul", { class: "appt-list" }, todays.map((a) => apptRow(a, state, { showDate: false })))
      : el("p", { class: "muted", text: S.appointments.emptyToday }));
  const upSection = section(S.appointments.upNext,
    upcoming.length
      ? el("ul", { class: "appt-list" }, upcoming.map((a) => apptRow(a, state, { showDate: true })))
      : el("p", { class: "muted", text: S.appointments.emptyUpNext }));

  const node = frame(
    pageHead(S.appointments.title),
    remindersStrip(),
    el("div", { class: "action-bar" }, linkButton("#/calendar/new", S.appointments.add, "primary")),
    el("p", { class: "muted", text: S.appointments.timezone }),
    todaySection,
    upSection,
    el("section", { class: "section cal-card", "aria-label": S.appointments.title }, el("div", { id: "cal-area", class: "cal-area" }, ...calendarNodes(state))),
  );
  return { title: S.meta.titles.appointments, node, nav: "appointments" };
}

// ---- Add and edit form ------------------------------------------------------

const TIME_RE = /^([01]\d|2[0-3]):[0-5]\d$/;

export function appointmentFormScreen({ aid }) {
  const state = store.get();
  const editing = Boolean(aid);
  const existing = editing ? state.appointments.find((a) => a.id === aid) : null;
  if (editing && (!existing || existing.status !== "scheduled")) {
    return { title: S.meta.titles.appointments, node: frame(pageHead(S.patient.notFound, { back: "#/calendar", backLabel: S.common.back })), nav: "appointments" };
  }
  const q = queryParams();
  const v0 = existing || { patientId: q.patient || "", date: q.date || "", time: "", reason: "" };
  const active = state.patients.filter((p) => !p.archived).slice().sort((a, b) => a.name.localeCompare(b.name));

  const patientSelect = el("select", { class: "input", "aria-required": "true" },
    el("option", { value: "" }, ""),
    active.map((p) => el("option", { value: p.id, selected: p.id === v0.patientId }, p.name)));
  const dateInput = el("input", { type: "date", class: "input", value: v0.date, "aria-required": "true" });
  const timeInput = el("input", { type: "time", class: "input", value: v0.time, "aria-required": "true" });
  const reasonInput = el("input", { type: "text", class: "input", autocomplete: "off", value: v0.reason || "" });

  const fields = {
    "ap-patient": field({ id: "ap-patient", label: S.appointments.formPatient, control: patientSelect, required: true }),
    "ap-date": field({ id: "ap-date", label: S.appointments.formDate, control: dateInput, required: true }),
    "ap-time": field({ id: "ap-time", label: S.appointments.formTime, control: timeInput, required: true }),
    "ap-reason": field({ id: "ap-reason", label: S.appointments.formReason, control: reasonInput }),
  };
  const check = (key) => {
    if (key === "ap-patient") return patientSelect.value ? "" : S.appointments.errPatient;
    if (key === "ap-date") return isISODate(dateInput.value) ? "" : S.appointments.errDate;
    if (key === "ap-time") return TIME_RE.test(timeInput.value) ? "" : S.appointments.errTime;
    return "";
  };
  const ORDER = ["ap-patient", "ap-date", "ap-time"];
  for (const key of ORDER) fields[key].control.addEventListener("blur", () => fields[key].setError(check(key)));

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });
  const form = el("form", { class: "form", novalidate: true, id: "appt-form" },
    fields["ap-patient"].wrap, fields["ap-date"].wrap, fields["ap-time"].wrap, fields["ap-reason"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.appointments.formSave),
      linkButton("#/calendar", S.appointments.formCancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const errors = [];
    for (const key of ORDER) {
      const message = check(key);
      fields[key].setError(message);
      if (message) errors.push({ id: key, text: message });
    }
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    const data = {
      patientId: patientSelect.value,
      date: dateInput.value,
      time: timeInput.value,
      reason: reasonInput.value.trim(),
    };
    try {
      mutate((next) => {
        if (editing) {
          const a = next.appointments.find((x) => x.id === aid);
          if (a) Object.assign(a, data);
        } else {
          next.apptSeq += 1;
          next.appointments.push({
            id: `APT-${String(next.apptSeq).padStart(4, "0")}`,
            seq: next.apptSeq,
            status: "scheduled",
            ...data,
          });
        }
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(editing ? S.appointments.editedToast : S.appointments.addedToast);
    go("/calendar");
  });

  const node = frame(
    pageHead(editing ? S.appointments.editTitle : S.appointments.formTitle, { back: "#/calendar", backLabel: S.common.back }),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.appointments, node, nav: "appointments", form: true };
}
