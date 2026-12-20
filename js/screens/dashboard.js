// Dashboard (default route #/dashboard). Renders only; every count comes from dashboardModel().
// Layout and wording: approval.md (geometry, D1-D4), style-spec.md. Route and sidebar wiring: integrator-agent.

import { S } from "../strings.js";
import { el, icon, todayISO, fmtDate, fmtLongDate, fmtMonth, weekdayNames, addMonths, monthStart } from "../lib.js";
import { dashboardModel } from "../dashboard-model.js";
import * as store from "../store.js";
import { linkButton } from "../ui.js";
import { frame } from "../data.js";

const LIST_LIMIT = 5;

const STATUS_WORD = {
  scheduled: S.dashboard.statusScheduled,
  done: S.dashboard.statusDone,
  cancelled: S.dashboard.statusCancelled,
};

function link(href, text, className = "dash-link") {
  return el("a", { class: className, href }, text);
}

function dashboardAction(href, text) {
  const action = linkButton(href, text, "primary", { class: "dash-more" });
  action.prepend(icon(href === "#/calendar/new" ? "add" : "calendar"));
  return action;
}

function emptyLine(text, href, actionText) {
  return el("div", { class: "dash-empty" },
    el("p", { text }),
    dashboardAction(href, actionText));
}

function statusBadge(status) {
  return el("span", { class: `dash-badge dash-badge-${status}`, text: STATUS_WORD[status] || status });
}

function patientLink(row) {
  return link(`#/patient/${row.patientId}`, row.patientName, "dash-link dash-name");
}

function panelHead(id, title, sub) {
  return [
    el("h2", { id, class: "dash-panel-title", text: title }),
    sub ? el("p", { class: "dash-panel-sub", text: sub }) : null,
  ];
}

// Numbers table behind every chart (chart takeaway is the aria-label; this gives the same values).
function numbersTable(headers, rows) {
  return el("details", { class: "dash-numbers" },
    el("summary", { text: S.dashboard.showNumbers }),
    el("table", { class: "dash-table" },
      el("thead", null, el("tr", null, headers.map((h) => el("th", { scope: "col", text: h })))),
      el("tbody", null, rows.map((cells) => el("tr", null, cells.map((c) => el("td", { text: String(c) })))))));
}

// ---- Search and actions -----------------------------------------------------

function searchForm() {
  const input = el("input", {
    id: "dash-search",
    class: "input dash-search-input",
    type: "search",
    name: "q",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: S.dashboard.searchPlaceholder,
  });
  return el("form", {
    class: "dash-search",
    role: "search",
    onsubmit: (event) => {
      event.preventDefault();
      location.hash = `#/patients?q=${encodeURIComponent(input.value.trim())}`;
    },
  },
  el("label", { class: "visually-hidden", for: "dash-search", text: S.dashboard.searchLabel }),
  input,
  el("button", { type: "submit", class: "btn btn-secondary dash-search-btn", text: S.dashboard.searchSubmit }));
}

// ---- KPI cards --------------------------------------------------------------

function kpiCard(iconName, label, value, sub, danger = false) {
  return el("article", { class: "dash-kpi" },
    el("div", { class: "dash-kpi-head" },
      el("span", { class: "dash-kpi-chip" }, icon(iconName)),
      el("p", { class: "dash-kpi-label", text: label })),
    el("p", { class: danger ? "dash-kpi-value dash-kpi-value-danger" : "dash-kpi-value", text: String(value) }),
    el("p", { class: "dash-kpi-sub", text: sub }));
}

// ---- Charts -----------------------------------------------------------------

function visitsChart(model, today) {
  const days = model.visitsOverTime;
  const total = days.reduce((sum, d) => sum + d.count, 0);
  const panel = el("section", { class: "dash-panel", "aria-labelledby": "dash-chart-a-title" },
    panelHead("dash-chart-a-title", S.dashboard.chartATitle, S.dashboard.chartASub));
  if (total === 0) {
    panel.append(emptyLine(S.dashboard.chartAEmpty, "#/calendar/new", S.dashboard.chartAction));
    return panel;
  }
  const max = Math.max(...days.map((d) => d.count), 1);
  const peak = days.reduce((best, d) => (d.count > best.count ? d : best), days[0]);
  const bars = el("div", {
    class: "dash-bars",
    role: "img",
    "aria-label": S.dashboard.chartAAria(total, fmtDate(peak.date), peak.count),
  }, days.map((d) => el("div", { class: d.date === today ? "dash-bar-col dash-bar-col-today" : "dash-bar-col" },
    el("span", { class: "dash-bar-value", text: String(d.count) }),
    el("div", { class: "dash-bar-track" },
      el("div", { class: "dash-bar", style: `height:${(d.count / max) * 100}%` })),
    el("span", { class: "dash-bar-day", text: String(Number(d.date.slice(8))) }))));
  panel.append(
    el("p", { class: "dash-axis-note", text: S.dashboard.axisMax(max) }),
    bars,
    numbersTable([S.dashboard.tableDate, S.dashboard.tableVisits],
      days.map((d) => [d.date === today ? `${fmtDate(d.date)} (${S.dashboard.today})` : fmtDate(d.date), d.count])));
  return panel;
}

function statusChart(model) {
  const c = model.statusCounts;
  const total = c.scheduled + c.done + c.cancelled;
  const panel = el("section", { class: "dash-panel", "aria-labelledby": "dash-chart-b-title" },
    panelHead("dash-chart-b-title", S.dashboard.chartBTitle, S.dashboard.chartBSub));
  if (total === 0) {
    panel.append(emptyLine(S.dashboard.chartBEmpty, "#/calendar/new", S.dashboard.chartAction));
    return panel;
  }
  const max = Math.max(c.scheduled, c.done, c.cancelled, 1);
  const rows = ["scheduled", "done", "cancelled"];
  panel.append(
    el("div", {
      class: "dash-status-list",
      role: "img",
      "aria-label": S.dashboard.chartBAria(c.scheduled, c.done, c.cancelled),
    }, rows.map((key) => el("div", { class: "dash-status-row" },
      el("span", { class: "dash-status-label", text: STATUS_WORD[key] }),
      el("div", { class: "dash-track" },
        el("div", { class: `dash-fill dash-fill-${key}`, style: `width:${(c[key] / max) * 100}%` })),
      el("span", { class: "dash-status-count", text: String(c[key]) })))),
    numbersTable([S.dashboard.tableStatus, S.dashboard.tableVisits],
      rows.map((key) => [STATUS_WORD[key], c[key]])));
  return panel;
}

// ---- Lists ------------------------------------------------------------------

function todayPanel(model) {
  const rows = model.today;
  const panel = el("section", { class: "dash-panel dash-today", "aria-labelledby": "dash-today-title" },
    panelHead("dash-today-title", S.dashboard.todayTitle, S.dashboard.todaySub));
  if (rows.length === 0) {
    panel.append(emptyLine(S.dashboard.todayEmpty, "#/calendar/new", S.dashboard.todayAction));
    return panel;
  }
  panel.append(el("ul", { class: "dash-list" }, rows.slice(0, LIST_LIMIT).map((r) => el("li", { class: "dash-row" },
    el("span", { class: "dash-row-time", text: r.time || S.dashboard.noTime }),
    el("div", { class: "dash-row-main" },
      patientLink(r),
      el("p", { class: "dash-meta", text: r.reason || S.dashboard.noReason })),
    statusBadge(r.status)))));
  if (rows.length > LIST_LIMIT) {
    panel.append(dashboardAction("#/calendar", S.dashboard.viewAll(rows.length)));
  }
  return panel;
}

function alertsPanel(model) {
  const rows = model.alerts;
  const panel = el("section", { class: "dash-panel dash-alerts", "aria-labelledby": "dash-alerts-title" },
    panelHead("dash-alerts-title", S.dashboard.alertsTitle, S.dashboard.alertsSub));
  if (rows.length === 0) {
    panel.append(emptyLine(S.dashboard.alertsEmpty, "#/calendar", S.dashboard.alertsAction));
    return panel;
  }
  panel.append(el("ul", { class: "dash-list" }, rows.slice(0, LIST_LIMIT).map((r) => el("li", { class: `dash-alert dash-alert-${r.kind}` },
    icon(r.kind === "overdue" ? "warning" : "schedule"),
    link(`#/patient/${r.patientId}`, r.text)))));
  if (rows.length > LIST_LIMIT) {
    panel.append(dashboardAction("#/calendar", S.dashboard.viewAll(rows.length)));
  }
  return panel;
}

function agendaPanel(model) {
  const rows = model.upcoming;
  const panel = el("section", { class: "dash-panel dash-agenda", "aria-labelledby": "dash-agenda-title" },
    panelHead("dash-agenda-title", S.dashboard.agendaTitle, S.dashboard.agendaSub));
  if (rows.length === 0) {
    panel.append(emptyLine(S.dashboard.agendaEmpty, "#/calendar/new", S.dashboard.agendaAction));
    return panel;
  }
  const groups = [];
  for (const r of rows) {
    const last = groups[groups.length - 1];
    if (last && last.date === r.date) last.rows.push(r);
    else groups.push({ date: r.date, rows: [r] });
  }
  panel.append(...groups.map((g) => el("div", { class: "dash-group" },
    el("p", { class: "dash-group-label", text: fmtDate(g.date) }),
    el("ul", { class: "dash-list" }, g.rows.map((r) => el("li", { class: "dash-row dash-row-agenda" },
      el("span", { class: "dash-row-time", text: r.time || S.dashboard.noTime }),
      el("div", { class: "dash-row-main" },
        patientLink(r),
        el("p", { class: "dash-meta", text: r.reason || S.dashboard.noReason })),
      statusBadge(r.status)))))));
  panel.append(dashboardAction("#/calendar", S.dashboard.calendarAction));
  return panel;
}

// ---- Month calendar ---------------------------------------------------------

// onNav(direction, panelEl) is called by prev/next; the screen rebuilds the panel for the new month.
function calendarPanel(cal, today, monthIso, onNav) {
  const navButton = (dir, label, iconName) => el("button", {
    type: "button",
    class: "dash-cal-nav",
    "data-dir": dir,
    "aria-label": label,
    onclick: (event) => onNav(dir, event.currentTarget.closest(".dash-cal")),
  }, icon(iconName));

  const todayCell = cal.days.find((d) => d.isToday && d.inMonth);
  const firstInMonth = cal.days.find((d) => d.inMonth);
  const rovingDate = (todayCell || firstInMonth || cal.days[0]).date;

  const cells = cal.days.map((d) => {
    const classes = ["dash-day"];
    if (!d.inMonth) classes.push("dash-day-out");
    if (d.isToday) classes.push("dash-day-today");
    return el("a", {
      class: classes.join(" "),
      href: "#/calendar",
      tabindex: d.date === rovingDate ? "0" : "-1",
      "aria-label": S.dashboard.dayAria(fmtLongDate(d.date), d.visitCount),
      "aria-current": d.isToday ? "date" : undefined,
      "data-date": d.date,
    },
    el("span", { class: "dash-day-num", "aria-hidden": "true", text: String(Number(d.date.slice(8))) }),
    d.visitCount > 0 ? el("span", { class: "dash-day-dot", "aria-hidden": "true" }) : null);
  });

  const grid = el("div", { class: "dash-cal-grid", role: "group", "aria-labelledby": "dash-cal-title" }, cells);
  grid.addEventListener("keydown", (event) => {
    const steps = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7 };
    const step = steps[event.key];
    if (step === undefined) return;
    const all = [...grid.querySelectorAll(".dash-day")];
    const idx = all.indexOf(document.activeElement);
    if (idx < 0) return;
    const target = all[idx + step];
    if (!target) return;
    event.preventDefault();
    all.forEach((c) => { c.tabIndex = -1; });
    target.tabIndex = 0;
    target.focus();
  });

  const panel = el("section", { class: "dash-panel dash-cal", "aria-labelledby": "dash-cal-title" },
    el("div", { class: "dash-cal-head" },
      navButton("prev", S.dashboard.prevMonth, "chevronLeft"),
      el("h2", { id: "dash-cal-title", class: "dash-cal-title", text: fmtMonth(monthIso) }),
      navButton("next", S.dashboard.nextMonth, "chevronRight")),
    el("div", { class: "dash-calendar-table" },
      el("div", { class: "dash-cal-week", "aria-hidden": "true" },
        weekdayNames("short").map((n) => el("span", { text: n }))),
      grid));
  const anyVisits = cal.days.some((d) => d.inMonth && d.visitCount > 0);
  if (!anyVisits) panel.append(emptyLine(S.dashboard.calendarEmpty, "#/calendar", S.dashboard.calendarAction));
  return panel;
}

// ---- Screen -----------------------------------------------------------------

export function dashboardScreen() {
  const today = todayISO();
  const model = dashboardModel(store.get(), today);
  let shownMonth = monthStart(today);

  function buildCalendar(cal, monthIso) {
    return calendarPanel(cal, today, monthIso, (dir, panelEl) => {
      shownMonth = addMonths(shownMonth, dir === "next" ? 1 : -1);
      const next = dashboardModel(store.get(), today, { calendarMonth: shownMonth }).calendar;
      const fresh = buildCalendar(next, shownMonth);
      panelEl.replaceWith(fresh);
      fresh.querySelector(`[data-dir="${dir}"]`).focus();
    });
  }

  const top = el("header", { class: "dash-top" },
    searchForm(),
    el("div", { class: "dash-actions" },
      linkButton("#/calendar/new", S.dashboard.newAppointment, "secondary", { class: "dash-action" }),
      linkButton("#/patients/new", S.dashboard.addPatient, "primary", { class: "dash-action" })));

  const head = el("div", { class: "dash-head" },
    el("h1", { class: "dash-title", tabindex: "-1", text: S.dashboard.title }),
    el("p", { class: "dash-sub", text: S.dashboard.todayLabel(fmtLongDate(today)) }));

  const kpis = el("div", { class: "dash-kpis" },
    kpiCard("person", S.dashboard.kpiActive, model.kpis.activePatients, S.dashboard.kpiActiveArchived(model.kpis.archivedPatients)),
    kpiCard("calendar", S.dashboard.kpiVisitsToday, model.kpis.visitsToday, S.dashboard.kpiVisitsTodaySub),
    kpiCard("schedule", S.dashboard.kpiUpcoming, model.kpis.upcoming7, S.dashboard.kpiUpcomingSub),
    kpiCard("warning", S.dashboard.kpiOverdue, model.kpis.overdue, S.dashboard.kpiOverdueSub, model.kpis.overdue > 0));

  const charts = el("div", { class: "dash-charts" },
    visitsChart(model, today),
    statusChart(model));

  const node = frame(el("div", { class: "dash" },
    top,
    head,
    kpis,
    charts,
    todayPanel(model),
    alertsPanel(model),
    el("div", { class: "dash-side" },
      buildCalendar(model.calendar, shownMonth),
      agendaPanel(model))));

  return { title: S.dashboard.metaTitle, node, nav: "dashboard" };
}
