// Patient chart by visit: the searchable list on the Chart tab (chartTab), the full entry for one
// date with previous/next (#/patient/:id/visit/:date), and the note form (#/patient/:id/chart/new).

import { S } from "../strings.js";
import { el, todayISO, fmtDate, formatNumber, isISODate } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { button, errorSummary, field, linkButton, notice, pageHead, section, toast } from "../ui.js";
import { CHART_FILTERS, chartDays, filterChartDays, labContextLabel, labTest, patientById } from "../domain.js";
import { go, queryParams } from "../router.js";
import { dialysisModalityLabel, labPicture } from "./shared.js";

const NOTE_FIELDS = ["subjective", "objective", "assessment", "plan"];
const BLANK_FILTER = { query: "", kind: "all", from: "", to: "" };
// Kept while the app is open so Back returns to the same filtered list. One patient at a time.
let filterUi = { patientId: null, ...BLANK_FILTER };

const visitStatus = (a) => (a.status === "done" ? S.appointments.statusDone : S.appointments.statusScheduled);

function vitalText(v) {
  const parts = [];
  if (v.systolic != null && v.diastolic != null) parts.push(`${v.systolic}/${v.diastolic} mmHg`);
  if (v.weight != null) parts.push(`${formatNumber(v.weight)} kg`);
  if (v.dryWeight != null) parts.push(`${S.patient.overview.dryWeightLabel} ${formatNumber(v.dryWeight)} kg`);
  if (labContextLabel(v.context)) parts.push(labContextLabel(v.context));
  return parts.join(" · ");
}

const labText = (ev) => `${ev.test ? ev.test.name : ev.lab.test} ${formatNumber(ev.lab.value)} ${ev.lab.unit || ""}`.trim();
const medicineText = (m) => [m.name, m.strength, m.dose, m.frequency].filter(Boolean).join(" · ");
const requestTests = (r) => [...r.tests.map((k) => labTest(k)?.name || k), r.other].filter(Boolean).join(", ");

function eventText(ev) {
  switch (ev.kind) {
    case "lab": return `${S.patient.eventLab}: ${labText(ev)}`;
    case "labImage": return `${S.patient.eventLabImage}: ${ev.image.id}`;
    case "labRequest": return `${S.patient.eventLabRequest}: ${requestTests(ev.request)}`;
    case "medStart": return `${S.patient.eventMedicineStarted}: ${medicineText(ev.medicine)}`;
    case "medStop": return `${S.patient.eventMedicineStopped}: ${ev.medicine.name}`;
    case "rx": return `${S.patient.eventPrescription}: ${S.rx.number(ev.rx.id)}`;
    case "dialysisDraft": return `${S.patient.eventDialysisDraft}: ${dialysisModalityLabel(ev.draft)} ${S.dialysis.versionNumber(ev.draft.version)}`;
    case "vital": return `${S.patient.eventVital}: ${vitalText(ev.vital)}`;
    case "visit": return `${S.patient.eventVisit}: ${[ev.appointment.time, ev.appointment.reason, visitStatus(ev.appointment)].filter(Boolean).join(" · ")}`;
    case "note": return `${S.patient.eventNote}: ${NOTE_FIELDS.filter((k) => ev.note[k]).map((k) => `${k[0].toUpperCase()}: ${ev.note[k]}`).join(" · ")}`;
    default: return "";
  }
}

// Searched text: what the list shows plus details that only the full entry shows.
function searchText(ev) {
  if (ev.kind === "rx") return `${eventText(ev)} ${ev.rx.lines.map((l) => `${l.name} ${l.directions}`).join(" ")}`;
  if (ev.kind === "medStart" || ev.kind === "medStop") return `${eventText(ev)} ${ev.medicine.directions} ${ev.medicine.note}`;
  return `${eventText(ev)} ${fmtDate(ev.date)}`;
}

function dayCard(p, day) {
  const labs = day.events.filter((ev) => ev.kind === "lab");
  const lines = day.events.filter((ev) => ev.kind !== "lab").map(eventText);
  if (labs.length) lines.push(`${S.chart.labLine(labs.length)}: ${labs.map(labText).join(", ")}`);
  return el("li", { class: "chart-day" },
    el("div", { class: "section-head" },
      el("h3", { class: "row-name" }, el("time", { datetime: day.date, text: fmtDate(day.date) })),
      linkButton(`#/patient/${p.id}/visit/${day.date}`, S.chart.open, "secondary", { "aria-label": S.chart.openLabel(fmtDate(day.date)) })),
    el("ul", { class: "chart-lines" }, lines.map((text) => el("li", { text }))));
}

export function chartTab(state, p) {
  if (filterUi.patientId !== p.id) filterUi = { patientId: p.id, ...BLANK_FILTER };
  const days = chartDays(state, p.id);
  if (!days.length) return section(S.chart.title, el("p", { class: "muted", text: S.chart.empty }));

  const controls = {
    query: el("input", { type: "search", class: "input", autocomplete: "off", spellcheck: "false", placeholder: S.chart.searchPlaceholder, value: filterUi.query }),
    kind: el("select", { class: "input" }, Object.keys(CHART_FILTERS).map((k) =>
      el("option", { value: k, selected: k === filterUi.kind }, S.chart.kinds[k]))),
    from: el("input", { type: "date", class: "input", value: filterUi.from }),
    to: el("input", { type: "date", class: "input", value: filterUi.to }),
  };
  const results = el("div", { class: "screen", "aria-live": "polite" });
  function update() {
    for (const key of Object.keys(controls)) filterUi[key] = controls[key].value;
    if (filterUi.from && filterUi.to && filterUi.from > filterUi.to) {
      results.replaceChildren(notice(S.lab.rangeInvalid, { kind: "warn" }));
      return;
    }
    const shown = filterChartDays(days, filterUi, searchText);
    results.replaceChildren(
      el("p", { class: "count-label", text: S.chart.count(shown.length) }),
      shown.length
        ? el("ol", { class: "timeline" }, shown.map((d) => dayCard(p, d)))
        : el("p", { class: "muted", text: S.chart.emptyFilter }));
  }
  for (const control of Object.values(controls)) control.addEventListener("input", update);
  update();

  return section(S.chart.title,
    el("p", { class: "muted", text: S.chart.note }),
    el("div", { class: "filter-grid" },
      field({ id: "chart-search", label: S.chart.search, control: controls.query }).wrap,
      field({ id: "chart-kind", label: S.chart.kind, control: controls.kind }).wrap,
      field({ id: "chart-from", label: S.chart.from, control: controls.from }).wrap,
      field({ id: "chart-to", label: S.chart.to, control: controls.to }).wrap),
    el("div", { class: "action-bar" }, button(S.chart.clear, () => {
      for (const key of Object.keys(controls)) controls[key].value = BLANK_FILTER[key];
      update();
    })),
    results);
}

// ---- Full entry for one date ------------------------------------------------

function noteArticle(note, appointments) {
  const visit = appointments.find((a) => a.id === note.appointmentId);
  const stamp = new Date(note.savedAt).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" });
  return el("article", { class: "chart-note" },
    el("p", { class: "row-meta", text: [note.id, visit ? S.chart.forVisit(visit.time) : "", S.chart.savedAt(stamp)].filter(Boolean).join(" · ") }),
    NOTE_FIELDS.map((k) => el("div", null,
      el("h3", { class: "row-name", text: S.chartForm[k] }),
      el("p", { class: note[k] ? "note-text" : "muted", text: note[k] || S.patient.overview.notRecorded }))));
}

function dayLabs(p, events) {
  return el("div", { class: "table-scroll" }, el("table", { class: "data-table result-table" },
    el("thead", null, el("tr", null, [S.lab.colTest, S.lab.colResult, S.lab.colUnit, S.lab.colContext, S.lab.colRange].map((text) => el("th", { scope: "col", text })))),
    el("tbody", null, events.map(({ lab, test }) => el("tr", null,
      el("td", null, el("a", { class: "cell-link", href: `#/patient/${p.id}/lab/${lab.test}?from=timeline`, text: test ? test.name : lab.test })),
      el("td", { text: formatNumber(lab.value) }),
      el("td", { text: lab.unit || S.lab.rangeNotEntered }),
      el("td", { text: labContextLabel(lab.context) || S.lab.contextOptions.none }),
      el("td", { text: lab.referenceRange || S.lab.rangeNotEntered }))))));
}

const lineList = (items) => el("ul", { class: "chart-lines" }, items);

export function visitScreen({ id, date }) {
  const state = store.get();
  const p = patientById(state, id);
  if (!p || !isISODate(date)) {
    return {
      title: S.meta.titles.visit,
      node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  const days = chartDays(state, id);
  const events = days.find((d) => d.date === date)?.events || [];
  const of = (...kinds) => events.filter((ev) => kinds.includes(ev.kind));
  const older = days.find((d) => d.date < date);
  const newer = days.filter((d) => d.date > date).pop();
  const step = (day, label) => (day ? linkButton(`#/patient/${id}/visit/${day.date}`, `${label}: ${fmtDate(day.date)}`, "secondary") : null);

  const appointments = of("visit").map((ev) => ev.appointment);
  const notes = of("note");
  const vitals = of("vital");
  const labs = of("lab");
  const images = of("labImage");
  const requests = of("labRequest");
  const treatment = of("medStart", "medStop", "rx");
  const dialysis = of("dialysisDraft");

  const node = frame(
    pageHead(S.chart.dayTitle(fmtDate(date)), { back: `#/patient/${id}?tab=timeline`, backLabel: S.chart.backToChart }),
    el("p", { class: "patient-meta" }, el("span", { text: p.name }), el("span", { text: p.id })),
    p.archived ? notice(S.patient.archivedBanner, { kind: "info" }) : null,
    el("nav", { class: "action-bar", "aria-label": S.chart.pager }, step(older, S.chart.older), step(newer, S.chart.newer)),
    p.archived || date > todayISO() ? null
      : el("div", { class: "action-bar" }, linkButton(`#/patient/${id}/chart/new?date=${date}`, S.chart.add, "primary")),
    events.length ? null : el("p", { class: "muted", text: S.chart.dayEmpty }),
    events.length ? section(S.chart.visitsTitle, appointments.length
      ? lineList(appointments.map((a) => el("li", { text: [a.time, a.reason || S.dashboard.noReason, visitStatus(a)].join(" · ") })))
      : el("p", { class: "muted", text: S.chart.noVisitLinked })) : null,
    notes.length ? section(S.chart.notesTitle, notes.map((ev) => noteArticle(ev.note, appointments))) : null,
    vitals.length ? section(S.patient.eventVital, lineList(vitals.map((ev) => el("li", { text: vitalText(ev.vital) })))) : null,
    labs.length ? section(S.chart.labsTitle, dayLabs(p, labs)) : null,
    images.length ? section(S.lab.picturesTitle, el("div", { class: "picture-grid" }, images.map((ev) => labPicture(ev.image)))) : null,
    requests.length ? section(S.chart.requestsTitle, lineList(requests.map(({ request }) => el("li", null,
      el("a", { class: "cell-link", href: `#/labrequest/${request.id}`, text: S.labRequest.number(request.id) }), ` ${requestTests(request)}`)))) : null,
    treatment.length ? section(S.chart.medicinesTitle, lineList(treatment.map((ev) => el("li", null,
      ev.kind === "rx" ? el("a", { class: "cell-link", href: `#/rx/${ev.rx.id}`, text: S.rx.number(ev.rx.id) }) : null,
      ev.kind === "rx" ? ` ${ev.rx.lines.map((l) => medicineText(l)).join("; ")}` : eventText(ev))))) : null,
    dialysis.length ? section(S.patient.tabs.dialysis, lineList(dialysis.map((ev) => el("li", null,
      el("a", { class: "cell-link", href: `#/patient/${id}?tab=dialysis`, text: eventText(ev) }))))) : null,
  );
  return { title: S.meta.titles.visit, node, nav: "patients" };
}

// ---- Add chart entry --------------------------------------------------------

export function chartFormScreen({ id }) {
  const state = store.get();
  const p = patientById(state, id);
  const presetDate = queryParams().date;
  const back = isISODate(presetDate) ? `#/patient/${id}/visit/${presetDate}` : `#/patient/${id}?tab=timeline`;
  if (!p || p.archived) {
    return {
      title: S.meta.titles.visit,
      node: frame(pageHead(p ? S.chartForm.title : S.patient.notFound, { back: p ? back : "#/patients", backLabel: S.common.back }),
        p ? notice(S.patient.archivedBanner, { kind: "info" }) : null),
      nav: "patients",
    };
  }
  const today = todayISO();
  const visits = state.appointments
    .filter((a) => a.patientId === id && a.status !== "cancelled" && a.date <= today)
    .sort((a, b) => (a.date + a.time < b.date + b.time ? 1 : -1));
  const wanted = isISODate(presetDate) ? presetDate : today;
  const preset = visits.find((a) => a.date === wanted);

  const visitSelect = el("select", { class: "input" },
    el("option", { value: "" }, S.chartForm.noVisit),
    visits.map((a) => el("option", { value: a.id, selected: a === preset }, [fmtDate(a.date), a.time, a.reason].filter(Boolean).join(" · "))));
  const dateInput = el("input", { type: "date", class: "input", max: today, value: wanted, "aria-required": "true" });
  const doneBox = el("input", { type: "checkbox", id: "cn-done", checked: true });
  const doneRow = el("label", { class: "check-label", for: "cn-done" }, doneBox, el("span", { text: S.chartForm.markDone }));
  const texts = Object.fromEntries(NOTE_FIELDS.map((k) => [k, el("textarea", { class: "input textarea", rows: "3" })]));
  const dateField = field({ id: "cn-date", label: S.chartForm.date, control: dateInput, required: true });
  const textFields = NOTE_FIELDS.map((k) => field({ id: `cn-${k}`, label: S.chartForm[k], control: texts[k], hint: S.chartForm[`${k}Hint`] }));
  const chosen = () => visits.find((a) => a.id === visitSelect.value) || null;

  // A linked visit fixes the date, so an entry can never sit under a different day than its visit.
  function syncVisit() {
    const a = chosen();
    if (a) dateInput.value = a.date;
    dateInput.readOnly = Boolean(a);
    doneRow.hidden = !a || a.status !== "scheduled";
  }
  visitSelect.addEventListener("change", syncVisit);
  syncVisit();

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });
  const form = el("form", { class: "form", novalidate: true, id: "chart-form" },
    field({ id: "cn-visit", label: S.chartForm.visit, control: visitSelect }).wrap,
    dateField.wrap,
    el("fieldset", { class: "fieldset" }, el("legend", { text: S.chartForm.soapLegend }), textFields.map((f) => f.wrap)),
    doneRow,
    el("p", { class: "field-hint", text: S.chartForm.note }),
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.chartForm.save),
      linkButton(back, S.chartForm.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const visit = chosen();
    const date = visit ? visit.date : dateInput.value;
    const note = Object.fromEntries(NOTE_FIELDS.map((k) => [k, texts[k].value.trim()]));
    const errors = [];
    const dateError = !isISODate(date) ? S.chartForm.errDateRequired : date > todayISO() ? S.chartForm.errDateFuture : "";
    dateField.setError(dateError);
    if (dateError) errors.push({ id: "cn-date", text: dateError });
    const blank = NOTE_FIELDS.every((k) => !note[k]);
    textFields[0].setError(blank ? S.chartForm.errBlank : "");
    if (blank) errors.push({ id: "cn-subjective", text: S.chartForm.errBlank });
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    try {
      mutate((next) => {
        next.chartSeq += 1;
        next.chartEntries.push({
          id: `CHT-${String(next.chartSeq).padStart(4, "0")}`,
          seq: next.chartSeq,
          patientId: id,
          appointmentId: visit ? visit.id : "",
          date,
          ...note,
          savedAt: new Date().toISOString(),
        });
        const a = visit && next.appointments.find((x) => x.id === visit.id);
        if (a && a.status === "scheduled" && doneBox.checked) a.status = "done";
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(S.chartForm.saved);
    go(`/patient/${id}/visit/${date}`);
  });

  const node = frame(pageHead(S.chartForm.title, { back, backLabel: S.common.back }),
    el("p", { class: "patient-meta" }, el("span", { text: p.name }), el("span", { text: p.id })),
    summaryBox, saveBox, form);
  return { title: S.meta.titles.visit, node, nav: "patients", form: true };
}
