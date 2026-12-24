// Patient chart (C3-C7). Route #/patient/:id[?tab=overview|labs|medicines|dialysis|timeline].
// Archived records are read-only (CR-15).

import { S } from "../strings.js";
import { el, todayISO, fmtDate, ageYears, icon, isISODate, formatNumber } from "../lib.js";
import * as store from "../store.js";
import { frame, mutate } from "../data.js";
import {
  LAB_CATEGORIES,
  activeMedicines,
  dialysisDraftsFor,
  labContextLabel,
  labGrid,
  labImagesFor,
  labRequestsFor,
  lastPrescription,
  latestDialysisDraft,
  latestLabs,
  modalityLabel,
  nextAppointment,
  patientById,
  vitalsFor,
} from "../domain.js";
import { pageHead, section, badge, notice, linkButton, openDialog, toast } from "../ui.js";
import { refresh, currentPathIs, queryParams } from "../router.js";
import { chartTab } from "./chart.js";
import { dialysisModalityLabel, labPicture, sexLabel } from "./shared.js";

const TABS = ["overview", "labs", "medicines", "dialysis", "timeline"];

function normalizeTab(raw) {
  const key = raw === "medications" ? "medicines" : raw;
  return TABS.includes(key) ? key : "overview";
}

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

function summaryRow(label, value, action = null) {
  return el("div", { class: "summary-row" },
    el("dt", { class: "summary-key", text: label }),
    el("dd", { class: "summary-value" }, value),
    action ? el("dd", { class: "summary-action" }, action) : null);
}

function viewAll(href, text, label) {
  return el("a", { class: "summary-link", href, "aria-label": label }, text, icon("chevronRight"));
}

function mutedOrText(val) {
  return val ? el("span", { text: val }) : el("span", { class: "muted", text: S.patient.overview.notRecorded });
}

function fmtSavedStamp(iso) {
  if (!iso) return S.patient.overview.notRecorded;
  const datePart = iso.slice(0, 10);
  const timePart = iso.slice(11, 16);
  return isISODate(datePart) ? `${fmtDate(datePart)}${timePart ? ` ${timePart}` : ""}` : iso;
}

// ---- Labs tab ---------------------------------------------------------------

function labRowItem(p, test, lab, fromTab) {
  const unit = lab.unit || test.unit || "";
  const ctx = labContextLabel(lab.context);
  const metaParts = [];
  if (ctx) metaParts.push(ctx);
  if (lab.referenceRange) metaParts.push(`${S.lab.colRange}: ${lab.referenceRange}`);
  return el("li", { class: "card-row" },
    el("a", { class: "card-link", href: `#/patient/${p.id}/lab/${test.key}?from=${fromTab}` },
      el("span", { class: "row-name", text: test.name }),
      el("span", { class: "row-value" }, `${formatNumber(lab.value)} `, unit ? el("span", { class: "unit", text: unit }) : null),
      metaParts.length ? el("span", { class: "row-meta", text: metaParts.join(" · ") }) : null),
    el("span", { class: "row-aside" },
      el("time", { class: "row-meta", datetime: lab.date, text: fmtDate(lab.date) })));
}

// One row per test, one column per date. The date sits in the header, so units stay beside each value.
function labTable(state, p) {
  const grid = labGrid(state, p.id);
  return el("div", { class: "table-scroll", tabindex: "0", role: "region", "aria-label": S.lab.tableTitle },
    el("table", { class: "data-table lab-grid" },
      el("thead", null, el("tr", null,
        el("th", { scope: "col", text: S.lab.colTest }),
        grid.dates.map((d) => el("th", { scope: "col" },
          el("a", { class: "cell-link", href: `#/patient/${p.id}/visit/${d}`, text: fmtDate(d) }))))),
      LAB_CATEGORIES.map((cat) => {
        const tests = grid.tests.filter((t) => t.category === cat.key);
        return tests.length ? el("tbody", null,
          el("tr", { class: "lab-grid-group" }, el("th", { scope: "rowgroup", colspan: grid.dates.length + 1 }, el("span", { text: cat.name }))),
          tests.map((t) => el("tr", null,
            el("th", { scope: "row" }, el("a", { class: "cell-link", href: `#/patient/${p.id}/lab/${t.key}?from=labs`, text: t.name })),
            grid.dates.map((d) => el("td", null, grid.results(t.key, d).map((lab) => el("div", null,
              `${formatNumber(lab.value)} `,
              el("span", { class: "unit", text: [lab.unit, labContextLabel(lab.context)].filter(Boolean).join(" · ") })))))))) : null;
      })));
}

function pictureCard(state, p, image, archived) {
  const encoded = state.labs.filter((l) => l.imageId === image.id).length;
  return el("li", { class: "picture-card" },
    labPicture(image),
    el("p", { class: "row-name", text: `${image.id} · ${fmtDate(image.date)}` }),
    el("p", { class: "row-meta", text: S.lab.encodedCount(encoded) }),
    archived ? null : linkButton(`#/patient/${p.id}/labs/new?image=${image.id}&from=labs`, S.lab.encodeFrom, "secondary", { "aria-label": S.lab.encodeFromLabel(image.id) }));
}

function labsTabContent(state, p, archived) {
  const images = labImagesFor(state, p.id);
  const requests = labRequestsFor(state, p.id);
  return el("div", { class: "screen" },
    state.labs.some((l) => l.patientId === p.id)
      ? section(S.lab.tableTitle, el("p", { class: "muted", text: S.lab.tableNote }), labTable(state, p))
      : section(S.lab.tableTitle, el("p", { class: "muted", text: S.patient.noLabs })),
    images.length ? section(S.lab.picturesTitle,
      el("ul", { class: "picture-grid" }, images.map((image) => pictureCard(state, p, image, archived)))) : null,
    requests.length ? section(S.labRequest.listTitle,
      el("ul", { class: "card-list" }, requests.map((r) => el("li", { class: "card-row" },
        el("a", { class: "card-link", href: `#/labrequest/${r.id}` },
          el("span", { class: "row-name", text: S.labRequest.number(r.id) }),
          el("span", { class: "row-meta", text: `${fmtDate(r.date)} · ${S.labRequest.testCount(r.tests.length + r.other.split(",").filter((x) => x.trim()).length)}` })))))) : null);
}

// ---- Medications tab --------------------------------------------------------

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

function medicinesTabContent(state, p, today, archived) {
  const meds = activeMedicines(state, p.id, today);
  const medBody = meds.length
    ? el("ul", { class: "card-list" }, meds.map((m) => el("li", { class: "card-row" },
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

  const issuedList = state.prescriptions
    .filter((rx) => rx.patientId === p.id)
    .slice()
    .reverse();

  const rxBody = issuedList.length
    ? el("ul", { class: "card-list" }, issuedList.map((rx) => el("li", { class: "card-row" },
      el("a", { class: "card-link", href: `#/rx/${rx.id}` },
        el("span", { class: "row-name", text: S.rx.number(rx.id) }),
        el("span", { class: "row-meta", text: S.patient.rxLine(fmtDate(rx.issuedDate), S.patient.rxIssued) })),
      el("span", { class: "row-aside" }, badge(S.patient.rxIssued, "ok", "lock")))))
    : el("p", { class: "muted", text: S.patient.noPrescription });

  return el("div", { class: "screen" },
    section(S.patient.currentMedicines, medBody),
    section(S.patient.rxSectionTitle,
      rxBody,
      archived ? null : el("p", { class: "card-foot" },
        linkButton(`#/patient/${p.id}/rx/new`, S.patient.newPrescription, "secondary"))));
}

// ---- Dialysis tab -----------------------------------------------------------

function dialysisFieldRows(d) {
  const f = d.fields || {};
  const rows = [];
  if (d.modality === "hd") {
    const pairs = [
      [S.dialysis.hd.schedule, f.schedule],
      [S.dialysis.hd.duration, f.duration],
      [S.dialysis.hd.access, f.access],
      [S.dialysis.hd.dialyzer, f.dialyzer],
      [S.dialysis.hd.bloodFlow, f.bloodFlow],
      [S.dialysis.hd.dialysateFlow, f.dialysateFlow],
      [S.dialysis.hd.dialysateComposition, f.dialysateComposition],
      [S.dialysis.hd.dialysateTemp, f.dialysateTemp],
      [S.dialysis.hd.targetWeight, f.targetWeight],
      [S.dialysis.hd.ufInstructions, f.ufInstructions],
      [S.dialysis.hd.anticoagulationLegend, f.anticoagulationNone ? S.dialysis.hd.explicitNoneValue : f.anticoagulationDetails],
    ];
    for (const [label, val] of pairs) rows.push([label, val]);
  } else if (d.pdSubtype === "capd") {
    const pairs = [
      [S.dialysis.capd.exchangeSchedule, f.exchangeSchedule],
      [S.dialysis.capd.solutionStrength, f.solutionStrength],
      [S.dialysis.capd.fillVolume, f.fillVolume],
      [S.dialysis.capd.dwellTime, f.dwellTime],
      [S.dialysis.capd.overnightLegend, f.overnightDwellNone ? S.dialysis.capd.explicitNoneValue : f.overnightDwellDetails],
    ];
    for (const [label, val] of pairs) rows.push([label, val]);
  } else {
    const pairs = [
      [S.dialysis.apd.duration, f.duration],
      [S.dialysis.apd.cycles, f.cycles],
      [S.dialysis.apd.fillVolume, f.fillVolume],
      [S.dialysis.apd.totalVolume, f.totalVolume],
      [S.dialysis.apd.solution, f.solution],
      [S.dialysis.apd.lastFillLegend, f.lastFillNone ? S.dialysis.apd.explicitNoneValue : f.lastFillDetails],
      [S.dialysis.apd.daytimeExchange, f.daytimeExchange],
      [S.dialysis.apd.tidalSettings, f.tidalSettings],
    ];
    for (const [label, val] of pairs) rows.push([label, val]);
  }
  if (d.note) rows.push([S.dialysis.note, d.note]);
  return rows;
}

function renderDraftSummaryList(d) {
  const rows = [
    summaryRow(S.dialysis.versionLabel, S.dialysis.versionNumber(d.version)),
    summaryRow(S.dialysis.effectiveDate, fmtDate(d.effectiveDate)),
    summaryRow(S.dialysis.savedAt, fmtSavedStamp(d.savedAt)),
    ...dialysisFieldRows(d).map(([k, v]) => summaryRow(k, mutedOrText(v))),
  ];
  if (d.modality === "pd") {
    rows.splice(1, 0, summaryRow(S.dialysis.pdSubtypeLegend, dialysisModalityLabel(d)));
  }
  return el("dl", { class: "summary-list" }, rows);
}

function dialysisModalityCard(titleText, emptyText, drafts) {
  if (!drafts.length) {
    return section(titleText, el("p", { class: "muted", text: emptyText }));
  }
  const latest = drafts[0];
  const prior = drafts.slice(1);
  const historyNode = prior.length
    ? el("details", { class: "draft-history-details" },
      el("summary", { class: "draft-history-summary" }, `${S.dialysis.historyTitle} (${prior.length})`),
      el("div", { class: "draft-history-list" }, prior.map((old) =>
        el("article", { class: "draft-history-item" },
          el("div", { class: "section-head" },
            el("h3", { class: "row-name", text: `${dialysisModalityLabel(old)} · ${S.dialysis.versionNumber(old.version)}` }),
            badge(S.dialysis.draftBadge, "draft", "edit")),
          renderDraftSummaryList(old)))))
    : el("p", { class: "muted", text: S.dialysis.historyEmpty });

  return section(titleText,
    el("div", { class: "section-head" },
      badge(S.dialysis.draftBadge, "draft", "edit"),
      el("span", { class: "row-meta", text: `${S.dialysis.versionNumber(latest.version)} · ${S.dialysis.effectiveDate}: ${fmtDate(latest.effectiveDate)}` })),
    renderDraftSummaryList(latest),
    historyNode);
}

function dialysisTabContent(state, p) {
  const hdDrafts = dialysisDraftsFor(state, p.id, "hd");
  const pdDrafts = dialysisDraftsFor(state, p.id, "pd");
  return el("div", { class: "screen" },
    notice(S.dialysis.safetyBanner, { kind: "warn" }),
    dialysisModalityCard(S.dialysis.latestHdTitle, S.dialysis.noHdDraft, hdDrafts),
    dialysisModalityCard(S.dialysis.latestPdTitle, S.dialysis.noPdDraft, pdDrafts));
}

// ---- Chart Tabs & Overview --------------------------------------------------

function chartTabs(p, active) {
  return el("nav", { class: "chart-tabs", "aria-label": S.patient.tabsLabel },
    TABS.map((t) => el("a", {
      class: "chart-tab",
      href: `#/patient/${p.id}?tab=${t}`,
      "aria-current": t === active ? "true" : null,
      "data-tab": t,
    }, S.patient.tabs[t])));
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

function overviewCardHead(titleText, actionNode = null) {
  return el("div", { class: "section-head" },
    el("h2", { class: "section-title", text: titleText }),
    actionNode);
}

function overviewGrid(state, p, today, archived) {
  const ov = S.patient.overview;
  const age = ageYears(p.birthDate, today);
  const base = `#/patient/${p.id}`;

  // 1. Identity & Diagnosis
  const identityCard = el("section", { class: "section overview-card overview-card-full" },
    overviewCardHead(ov.identityTitle,
      archived ? null : linkButton(`${base}/edit`, S.patient.editClinicalSummary, "secondary")),
    el("dl", { class: "summary-list" },
      summaryRow(ov.idLabel, p.id),
      summaryRow(ov.dobLabel, fmtDate(p.birthDate)),
      summaryRow(ov.ageSexLabel, S.patients.rowMeta(age, sexLabel(p.sex))),
      summaryRow(ov.phoneLabel, mutedOrText(p.phone)),
      summaryRow(ov.diagnosisLabel, mutedOrText(p.diagnosis))));

  // 2. Allergies
  const allergiesCard = el("section", { class: "section overview-card" },
    overviewCardHead(ov.allergiesTitle),
    p.allergies ? el("p", { text: p.allergies }) : el("p", { class: "muted", text: ov.notRecorded }));

  // 3. Modality
  const modalityCard = el("section", { class: "section overview-card" },
    overviewCardHead(ov.modalityTitle),
    el("dl", { class: "summary-list" },
      summaryRow(ov.modalityLabel, p.modality ? modalityLabel(p.modality) : mutedOrText("")),
      summaryRow(ov.modalityNoteLabel, mutedOrText(p.modalityNote))));

  // 4. Recent Labs & Trends
  const labs = latestLabs(state, p.id);
  const labsBody = labs.length
    ? el("ul", { class: "card-list" }, labs.slice(0, 4).map(({ test, lab }) => labRowItem(p, test, lab, "overview")))
    : el("p", { class: "muted", text: S.patient.noLabs });
  const labsCard = el("section", { class: "section overview-card" },
    overviewCardHead(ov.labsTitle, labs.length ? viewAll(`${base}?tab=labs`, S.patient.viewAll, S.patient.viewAllLabel(ov.labsTitle)) : null),
    labsBody);

  // 5. BP & Weight
  const vitals = vitalsFor(state, p.id);
  const latestBp = vitals.find((v) => v.systolic != null && v.diastolic != null) || null;
  const latestWt = vitals.find((v) => v.weight != null) || null;
  const latestDryWt = vitals.find((v) => v.dryWeight != null) || null;

  const formatVitalMeta = (v) => {
    const parts = [fmtDate(v.date)];
    const ctx = labContextLabel(v.context);
    if (ctx) parts.push(ctx);
    return parts.join(" · ");
  };

  const bpDisplay = latestBp
    ? el("span", { class: "card-main" },
      el("span", { class: "row-name", text: `${latestBp.systolic}/${latestBp.diastolic} mmHg` }),
      el("span", { class: "row-meta", text: formatVitalMeta(latestBp) }))
    : mutedOrText("");

  const wtDisplay = latestWt
    ? el("span", { class: "card-main" },
      el("span", { class: "row-name", text: `${formatNumber(latestWt.weight)} kg` }),
      el("span", { class: "row-meta", text: formatVitalMeta(latestWt) }))
    : mutedOrText("");

  const dryWtDisplay = latestDryWt
    ? `${formatNumber(latestDryWt.dryWeight)} kg`
    : mutedOrText("");

  const vitalsCard = el("section", { class: "section overview-card" },
    overviewCardHead(ov.vitalsTitle,
      archived ? null : linkButton(`${base}/vitals/new`, S.patient.recordVitals, "secondary")),
    el("dl", { class: "summary-list" },
      summaryRow(ov.bpLabel, bpDisplay),
      summaryRow(ov.weightLabel, wtDisplay),
      summaryRow(ov.dryWeightLabel, dryWtDisplay)));

  // 6. Active Treatment (Meds + Issued Rx + Dialysis draft summary)
  const meds = activeMedicines(state, p.id, today);
  const rx = lastPrescription(state, p.id);
  const hdLatest = latestDialysisDraft(state, p.id, "hd");
  const pdLatest = latestDialysisDraft(state, p.id, "pd");

  const medValue = meds.length
    ? el("ul", { class: "summary-items" },
      el("li", { class: "summary-sub", text: S.patient.activeCount(meds.length) }),
      meds.slice(0, 3).map((m) => el("li", { class: "summary-item" },
        el("span", { class: "row-name", text: m.name }),
        el("span", { class: "row-meta", text: [m.strength, m.frequency].filter(Boolean).join(" · ") || S.rx.fieldNotEntered }))),
      meds.length > 3 ? el("li", { class: "summary-sub", text: S.patient.additionalCount(meds.length - 3) }) : null)
    : el("span", { class: "muted", text: S.patient.noMedicines });

  const rxValue = rx
    ? el("a", { class: "card-link", href: `#/rx/${rx.id}` },
      el("span", { class: "row-name", text: S.rx.number(rx.id) }),
      el("span", { class: "row-meta", text: S.patient.rxLine(fmtDate(rx.issuedDate), S.patient.rxIssued) }))
    : el("span", { class: "muted", text: S.patient.noPrescription });

  const dialysisSummaries = [hdLatest, pdLatest].filter(Boolean);
  const dialysisValue = dialysisSummaries.length
    ? el("ul", { class: "summary-items" }, dialysisSummaries.map((d) =>
      el("li", { class: "summary-item" },
        badge(S.dialysis.draftBadge, "draft", "edit"),
        el("a", { class: "card-link", href: `${base}?tab=dialysis` },
          `${dialysisModalityLabel(d)} · ${S.dialysis.versionNumber(d.version)} (${fmtDate(d.effectiveDate)})`))))
    : el("span", { class: "muted", text: ov.noDialysis });

  const treatmentCard = el("section", { class: "section overview-card" },
    overviewCardHead(ov.treatmentTitle),
    el("dl", { class: "summary-list" },
      summaryRow(ov.medsSubLabel, medValue,
        meds.length ? viewAll(`${base}?tab=medicines`, S.patient.viewAll, S.patient.viewAllLabel(ov.medsSubLabel)) : null),
      summaryRow(ov.rxSubLabel, rxValue),
      summaryRow(ov.dialysisSubLabel, dialysisValue,
        dialysisSummaries.length ? viewAll(`${base}?tab=dialysis`, S.patient.viewAll, S.patient.viewAllLabel(ov.dialysisSubLabel)) : null)));

  // 7. Follow-up
  const next = nextAppointment(state, p.id, today);
  const visitValue = next
    ? el("span", { class: "card-main" },
      el("span", { class: "row-name", text: `${fmtDate(next.date)}${next.time ? ` · ${next.time}` : ""}` }),
      el("span", { class: "row-meta", text: next.reason || S.appointments.title }))
    : el("span", { class: "muted", text: S.patient.noVisit });

  const followUpCard = el("section", { class: "section overview-card" },
    overviewCardHead(ov.followUpTitle,
      archived ? null : linkButton(`#/calendar/new?patient=${encodeURIComponent(p.id)}`, S.patient.addAppointment, "secondary")),
    visitValue,
    el("p", { class: "card-foot" },
      viewAll("#/calendar", S.patient.openCalendar, S.patient.openCalendar),
      " · ",
      viewAll(`${base}?tab=timeline`, S.patient.openTimeline, S.patient.openTimeline)));

  // 8. Record Status (Archive / Restore)
  const statusCard = el("section", { class: "section overview-card overview-card-full" },
    overviewCardHead(ov.recordStatusTitle,
      badge(archived ? ov.statusArchived : ov.statusActive, archived ? "neutral" : "ok", archived ? "lock" : "check")),
    el("p", { class: "muted", text: archived ? ov.statusArchivedBody : ov.statusActiveBody }),
    el("div", { class: "action-bar" },
      el("button", {
        type: "button",
        class: archived ? "btn btn-primary" : "btn btn-secondary",
        onclick: () => archiveDialog(p, archived),
      }, archived ? S.patient.restore : S.patient.archive)));

  return el("div", { class: "overview-grid" },
    identityCard,
    allergiesCard,
    modalityCard,
    labsCard,
    vitalsCard,
    treatmentCard,
    followUpCard,
    statusCard);
}

// ---- Screen Entry -----------------------------------------------------------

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
  const tab = normalizeTab(q.tab);
  const tabsNode = chartTabs(p, tab);

  let actions = null;
  if (!archived) {
    if (tab === "labs") {
      actions = el("div", { class: "action-bar" },
        linkButton(`#/patient/${p.id}/labs/new?from=labs`, S.patient.addLab, "primary"),
        linkButton(`#/patient/${p.id}/labrequest/new`, S.patient.addLabRequest, "secondary"));
    } else if (tab === "medicines") {
      actions = el("div", { class: "action-bar" },
        linkButton(`#/patient/${p.id}/medicine/new?from=medicines`, S.patient.addMedicine, "primary"));
    } else if (tab === "dialysis") {
      actions = el("div", { class: "action-bar" },
        linkButton(`#/patient/${p.id}/dialysis/hd/new`, S.patient.addHdPrescription, "primary"),
        linkButton(`#/patient/${p.id}/dialysis/pd/new`, S.patient.addPdPrescription, "secondary"));
    } else if (tab === "timeline") {
      actions = el("div", { class: "action-bar" },
        linkButton(`#/patient/${p.id}/chart/new`, S.chart.add, "primary"));
    }
  }

  let archivedBlock = null;
  if (archived) {
    archivedBlock = el("div", { class: "archived-block" },
      notice(S.patient.archivedBanner, { kind: "info" }),
      el("div", { class: "action-bar" },
        el("button", {
          type: "button",
          class: "btn btn-primary",
          onclick: () => archiveDialog(p, true),
        }, S.patient.restore)));
  }

  let content;
  if (tab === "labs") content = labsTabContent(state, p, archived);
  else if (tab === "medicines") content = medicinesTabContent(state, p, today, archived);
  else if (tab === "dialysis") content = dialysisTabContent(state, p);
  else if (tab === "timeline") content = chartTab(state, p);
  else content = overviewGrid(state, p, today, archived);

  const node = frame(
    el("div", { class: "chart-head" },
      pageHead(p.name, { back: "#/patients", backLabel: S.patient.backLink }),
      meta,
      tabsNode),
    archivedBlock,
    actions,
    content,
  );
  const focus = q.tab ? tabsNode.querySelector('[aria-current="true"]') : null;
  return { title: S.meta.titles.patient, node, nav: "patients", focus };
}
