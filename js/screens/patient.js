// Patient detail (C3-C7). Route #/patient/:id. Archived records are read-only (CR-15).

import { S } from "../strings.js";
import { el, todayISO, fmtDate, ageYears, icon, isISODate } from "../lib.js";
import * as store from "../store.js";
import { frame, mutate } from "../data.js";
import { activeMedicines, flagFor, flagText, latestLabs, lastPrescription, nextAppointment, patientById, timelineFor } from "../domain.js";
import { pageHead, section, badge, notice, linkButton, openDialog, toast } from "../ui.js";
import { refresh, currentPathIs, go, queryParams } from "../router.js";
import { sexLabel } from "./shared.js";

function mutateIfHere(id, fn) {
  mutate(fn);
  if (currentPathIs(`/patient/${id}`)) refresh();
}

function archive(id, archivedValue) {
  mutateIfHere(id, (state) => {
    const p = patientById(state, id);
    if (p) p.archived = archivedValue;
  });
}

function setMedicineStop(id, medicineId, stopValue) {
  mutateIfHere(id, (state) => {
    const m = state.medicines.find((x) => x.id === medicineId);
    if (m) m.stop = stopValue;
  });
}

function overviewList(title, items) {
  const limit = 4;
  const first = el("ul", { class: "card-list" }, items.slice(0, limit));
  if (items.length <= limit) return first;
  const label = "+" + S.patient.moreCount(items.length - limit);
  return [first, el("details", {},
    el("summary", { class: "card-more", "aria-label": `${label}: ${title}` }, label),
    el("ul", { class: "card-list" }, items.slice(limit)))];
}

function labCard(state, p) {
  const rows = latestLabs(state, p.id);
  const body = rows.length
    ? overviewList(S.patient.latestLabs, rows.map(({ test, lab }) => {
      const flag = flagFor(lab.value, test);
      return el("li", { class: "card-row" },
        el("a", { class: "card-link", href: `#/patient/${p.id}/lab/${test.key}?from=labs` },
          el("span", { class: "row-name", text: test.name }),
          el("span", { class: "row-value" }, `${lab.value} `, el("span", { class: "unit", text: lab.unit }))),
        el("span", { class: "row-aside" },
          badge(flagText(flag), flag === "within" ? "ok" : "flag", flag === "within" ? "check" : "warning"),
          el("time", { datetime: lab.date, text: fmtDate(lab.date) })));
    }))
    : el("p", { class: "muted", text: S.patient.noLabs });
  return section(S.patient.latestLabs, body);
}

function medicinesCard(state, p, today, archived) {
  const meds = activeMedicines(state, p.id, today);
  const body = meds.length
    ? overviewList(S.patient.currentMedicines, meds.map((m) => el("li", { class: "card-row" },
      el("div", { class: "card-main" },
        el("span", { class: "row-name", text: m.name }),
        el("span", { class: "row-meta", text: [m.strength, m.dose, m.frequency, m.route].filter(Boolean).join(" · ") || S.rx.fieldNotEntered }),
        el("span", { class: "row-meta", text: `${S.rx.colDirections}: ${m.directions || S.rx.fieldNotEntered}` })),
      archived ? null : el("div", { class: "card-actions" },
        linkButton(`#/patient/${p.id}/medicine/${m.id}/edit?from=medicines`, S.patient.editMedicine, "secondary", { "aria-label": `${S.patient.editMedicine}: ${m.name}` }),
        el("button", {
          type: "button",
          class: "btn btn-secondary",
          "aria-label": `${S.patient.stopMedicine}: ${m.name}`,
          onclick: () => confirmStop(p, m),
        }, S.patient.stopMedicine)))))
    : el("p", { class: "muted", text: S.patient.noMedicines });
  return section(S.patient.currentMedicines, body,
    archived ? null : el("p", { class: "card-foot" }, linkButton(`#/patient/${p.id}/medicine/new?from=medicines`, S.patient.addMedicine, "secondary")));
}

function confirmStop(p, m) {
  const previous = m.stop || "";
  const today = todayISO();
  openDialog({
    title: S.medicineForm.stopTitle(m.name),
    body: el("p", { text: S.medicineForm.stopBody }),
    actions: [
      { label: S.medicineForm.stopCancel, variant: "secondary", safe: true },
      {
        label: S.medicineForm.stopConfirm,
        variant: "destructive",
        onClick: () => {
          // D-19(b): a stop date earlier than the start date is a validation error.
          if (m.start && isISODate(m.start) && today < m.start) {
            toast(S.medicineForm.errStopBeforeStart);
            return;
          }
          setMedicineStop(p.id, m.id, today);
          toast(S.medicineForm.stopped(m.name), { undo: () => setMedicineStop(p.id, m.id, previous) });
        },
      },
    ],
  });
}

function timelineText(ev) {
  switch (ev.kind) {
    case "lab":
      return `${S.patient.eventLab}: ${ev.test ? ev.test.name : ev.lab.test} ${ev.lab.value} ${ev.lab.unit}`;
    case "medStart":
      return `${S.patient.eventMedicineStarted}: ${ev.medicine.name}`;
    case "medStop":
      return `${S.patient.eventMedicineStopped}: ${ev.medicine.name}`;
    case "rx":
      return `${S.patient.eventPrescription}: ${S.rx.number(ev.rx.id)}`;
    case "visit":
      return `${S.patient.eventVisit}${ev.appointment.reason ? `: ${ev.appointment.reason}` : ""}`;
    default:
      return "";
  }
}

function timelineCard(state, p) {
  const events = timelineFor(state, p.id);
  const body = events.length
    ? el("ol", { class: "timeline" }, events.map((ev) => {
      const href = ev.kind === "rx" ? `#/rx/${ev.rx.id}` : ev.kind === "lab" ? `#/patient/${p.id}/lab/${ev.lab.test}` : null;
      const text = timelineText(ev);
      return el("li", { class: `timeline-item timeline-${ev.kind}` },
        el("time", { datetime: ev.date, class: "timeline-date", text: fmtDate(ev.date) }),
        href ? el("a", { class: "timeline-text", href, text }) : el("span", { class: "timeline-text", text }));
    }))
    : el("p", { class: "muted", text: S.patient.timelineEmpty });
  return section(S.patient.timelineTitle, el("p", { class: "muted", text: S.patient.timelineNote }), body);
}

// NEPHRO-DESIGN-02: chart sections, one tap from the overview. The tab lives in the hash
// query (?tab=) so browser Back returns to the previous section.
const TABS = ["overview", "labs", "medicines", "timeline"];

function chartTabs(p, active) {
  return el("nav", { class: "chart-tabs", "aria-label": S.patient.tabsLabel },
    TABS.map((t) => el("a", {
      class: "chart-tab",
      href: `#/patient/${p.id}?tab=${t}`,
      "aria-current": t === active ? "true" : null,
      "data-tab": t,
    }, S.patient.tabs[t])));
}

function summaryRow(label, value, action) {
  return el("div", { class: "summary-row" },
    el("dt", { class: "summary-key", text: label }),
    el("dd", { class: "summary-value" }, value),
    action ? el("dd", { class: "summary-action" }, action) : null);
}

function viewAll(href, text, label) {
  return el("a", { class: "summary-link", href, "aria-label": label }, text, icon("chevronRight"));
}

function overviewCard(state, p, today) {
  const labs = latestLabs(state, p.id);
  const meds = activeMedicines(state, p.id, today);
  const rx = lastPrescription(state, p.id);
  const next = nextAppointment(state, p.id, today);
  const base = `#/patient/${p.id}`;

  const labValue = labs.length
    ? el("ul", { class: "summary-items" }, labs.slice(0, 3).map(({ test, lab }) => {
      const flag = flagFor(lab.value, test);
      return el("li", { class: "summary-lab" },
        el("span", { class: "summary-lab-main" },
          el("span", { class: "row-name", text: test.name }),
          el("span", { class: "row-value" }, `${lab.value} `, el("span", { class: "unit", text: lab.unit })),
          el("time", { class: "row-meta", datetime: lab.date, text: fmtDate(lab.date) })),
        badge(flagText(flag), flag === "within" ? "ok" : "flag", flag === "within" ? "check" : "warning"));
    }), labs.length > 3 ? el("li", { class: "summary-sub", text: "+" + S.patient.moreCount(labs.length - 3) }) : null)
    : el("span", { class: "muted", text: S.patient.noLabs });

  const medValue = meds.length
    ? el("ul", { class: "summary-items" },
      el("li", { class: "summary-sub", text: S.patient.activeCount(meds.length) }),
      meds.slice(0, 3).map((m) => el("li", { class: "summary-item" },
        el("span", { class: "row-name", text: m.name }),
        el("span", { class: "row-meta", text: [m.strength, m.frequency].filter(Boolean).join(" · ") || S.rx.fieldNotEntered }))),
      meds.length > 3 ? el("li", { class: "summary-sub", text: "+" + S.patient.moreCount(meds.length - 3) }) : null)
    : el("span", { class: "muted", text: S.patient.noMedicines });

  const rxValue = rx
    ? el("a", { class: "card-link", href: `#/rx/${rx.id}` },
      el("span", { class: "row-name", text: S.rx.number(rx.id) }),
      el("span", { class: "row-meta", text: S.patient.rxLine(fmtDate(rx.issuedDate), S.patient.rxIssued) }))
    : el("span", { class: "muted", text: S.patient.noPrescription });

  const visitValue = next
    ? el("span", { class: "card-main" },
      el("span", { class: "row-name", text: `${fmtDate(next.date)}${next.time ? ` · ${next.time}` : ""}` }),
      el("span", { class: "row-meta", text: next.reason || S.appointments.title }))
    : el("span", { class: "muted", text: S.patient.noVisit });

  return el("section", { class: "section overview", "aria-labelledby": "overview-title" },
    el("h2", { class: "section-title", id: "overview-title", text: S.patient.overviewTitle }),
    el("dl", { class: "summary-list" },
      summaryRow(S.patient.latestLabs, labValue,
        labs.length ? viewAll(`${base}?tab=labs`, S.patient.viewAll, S.patient.viewAllLabel(S.patient.latestLabs)) : null),
      summaryRow(S.patient.currentMedicines, medValue,
        meds.length ? viewAll(`${base}?tab=medicines`, S.patient.viewAll, S.patient.viewAllLabel(S.patient.currentMedicines)) : null),
      summaryRow(S.patient.lastPrescription, rxValue, null),
      summaryRow(S.patient.nextVisit, visitValue,
        viewAll("#/calendar", S.patient.openCalendar, S.patient.openCalendar))),
    el("p", { class: "card-foot" },
      viewAll(`${base}?tab=timeline`, S.patient.openTimeline, S.patient.openTimeline)));
}

function moreDialog(p) {
  const archivedNow = Boolean(p.archived);
  openDialog({
    title: S.patient.more,
    body: el("p", { text: p.name }),
    actions: [
      { label: S.patient.addAppointment, variant: "secondary", onClick: () => go(`/calendar/new?patient=${encodeURIComponent(p.id)}`) },
      {
        label: archivedNow ? S.patient.restore : S.patient.archive,
        variant: "secondary",
        onClick: () => archiveDialog(p, archivedNow),
      },
      { label: S.common.close, variant: "secondary", safe: true },
    ],
  });
}

function archiveDialog(p, archivedNow) {
  if (archivedNow) {
    openDialog({
      title: S.patient.restoreTitle(p.name),
      body: el("p", { text: S.patient.restoreBody }),
      actions: [
        { label: S.patient.restoreCancel, variant: "secondary", safe: true },
        {
          label: S.patient.restoreConfirm,
          variant: "primary",
          onClick: () => {
            archive(p.id, false);
            toast(S.patient.restoredToast(p.name), { undo: () => archive(p.id, true) });
          },
        },
      ],
    });
    return;
  }
  openDialog({
    title: S.patient.archiveTitle(p.name),
    body: el("p", { text: S.patient.archiveBody }),
    actions: [
      { label: S.patient.archiveCancel, variant: "secondary", safe: true },
      {
        label: S.patient.archiveConfirm,
        variant: "destructive",
        onClick: () => {
          archive(p.id, true);
          toast(S.patient.archivedToast(p.name), { undo: () => archive(p.id, false) });
        },
      },
    ],
  });
}

export function patientScreen({ id }) {
  const state = store.get();
  const p = patientById(state, id);
  if (!p) {
    return {
      title: S.meta.titles.patient,
      node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.patient.backLink })),
      nav: "patients",
    };
  }
  const today = todayISO();
  const archived = Boolean(p.archived);
  const age = ageYears(p.birthDate, today);

  const meta = el("p", { class: "patient-meta" },
    el("span", { text: p.id }),
    el("span", { text: S.patients.rowMeta(age, sexLabel(p.sex)) }),
    p.diagnosis ? el("span", { text: p.diagnosis }) : null,
    archived ? badge(S.patients.tabArchived, "neutral", "lock") : null);

  const q = queryParams();
  const tab = TABS.includes(q.tab) ? q.tab : "overview";
  const tabsNode = chartTabs(p, tab);

  const actions = archived
    ? el("div", { class: "action-bar" }, el("button", { type: "button", class: "btn btn-secondary", onclick: () => moreDialog(p) }, S.patient.more))
    : el("div", { class: "action-bar" },
      linkButton(`#/patient/${p.id}/rx/new`, S.patient.newPrescription, "primary"),
      linkButton(`#/patient/${p.id}/labs/new?from=${tab}`, S.patient.addLab, "secondary"),
      linkButton(`#/patient/${p.id}/medicine/new?from=${tab}`, S.patient.addMedicine, "secondary"),
      el("button", { type: "button", class: "btn btn-secondary", onclick: () => moreDialog(p) }, S.patient.more));

  let content;
  if (tab === "labs") content = labCard(state, p);
  else if (tab === "medicines") content = medicinesCard(state, p, today, archived);
  else if (tab === "timeline") content = timelineCard(state, p);
  else content = overviewCard(state, p, today);

  const node = frame(
    el("div", { class: "chart-head" },
      pageHead(p.name, { back: "#/patients", backLabel: S.patient.backLink }),
      meta,
      tabsNode),
    archived ? notice(S.patient.archivedBanner, { kind: "info" }) : null,
    actions,
    content,
  );
  // A section switch keeps keyboard focus on the chosen section link (the h1 on first open).
  const focus = q.tab ? tabsNode.querySelector('[aria-current="true"]') : null;
  return { title: S.meta.titles.patient, node, nav: "patients", focus };
}
