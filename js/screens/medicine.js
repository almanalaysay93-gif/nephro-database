// Medicine add and edit forms (C-med). Routes #/patient/:id/medicine/new and
// #/patient/:id/medicine/:mid/edit. Directions are typed by the doctor and never
// written by the app (D-10). Validation on blur and submit (CR-16).

import { S } from "../strings.js";
import { el, todayISO, isISODate } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { field, errorSummary, pageHead, notice, linkButton, toast } from "../ui.js";
import { go, queryParams } from "../router.js";
import { patientById } from "../domain.js";

const ORDER = ["med-name", "med-start", "med-stop"];

// Origin chart tab from the ?from= param (NEPHRO-DESIGN-02-FIX). Missing or unknown means overview.
// Local copy of the list in patient.js; shared.js is outside this change.
const ORIGIN_TABS = ["overview", "labs", "medicines", "dialysis", "timeline"];
function originTab(q) {
  const raw = q.from === "medications" ? "medicines" : q.from;
  return ORIGIN_TABS.includes(raw) ? raw : "overview";
}

function check(id, v) {
  if (id === "med-name") return v.name.trim() ? "" : S.medicineForm.errName;
  if (id === "med-start") {
    if (!v.start || !isISODate(v.start)) return S.medicineForm.errStartRequired;
    return "";
  }
  if (id === "med-stop") {
    if (v.stop && isISODate(v.stop) && isISODate(v.start) && v.stop < v.start) return S.medicineForm.errStopBeforeStart;
    return "";
  }
  return "";
}

function fieldNode(id, label, control, hint, required) {
  return field({ id, label, control, hint, required });
}

export function medicineFormScreen({ id, mid }) {
  const state = store.get();
  const p = patientById(state, id);
  const editing = Boolean(mid);
  const from = originTab(queryParams());
  const existing = editing ? state.medicines.find((m) => m.id === mid && m.patientId === id) : null;

  if (!p || (editing && !existing)) {
    return {
      title: S.meta.titles.patient,
      node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  const title = editing ? S.medicineForm.editTitle : S.medicineForm.addTitle;
  if (p.archived) {
    return {
      title: S.meta.titles.patient,
      node: frame(pageHead(title, { back: `#/patient/${id}?tab=${from}`, backLabel: S.patient.backLink }),
        notice(S.patient.archivedBanner, { kind: "info" })),
      nav: "patients",
    };
  }

  const v0 = existing || {};
  const inputs = {
    name: el("input", { type: "text", class: "input", autocomplete: "off", value: v0.name || "" }),
    strength: el("input", { type: "text", class: "input", autocomplete: "off", value: v0.strength || "" }),
    dose: el("input", { type: "text", class: "input", autocomplete: "off", value: v0.dose || "" }),
    route: el("input", { type: "text", class: "input", autocomplete: "off", value: v0.route || "" }),
    frequency: el("input", { type: "text", class: "input", autocomplete: "off", value: v0.frequency || "" }),
    directions: el("textarea", { class: "input textarea", rows: "3" }, v0.directions || ""),
    start: el("input", { type: "date", class: "input", value: v0.start || "" }),
    stop: el("input", { type: "date", class: "input", value: v0.stop || "" }),
    note: el("textarea", { class: "input textarea", rows: "2" }, v0.note || ""),
  };
  const fields = {
    "med-name": fieldNode("med-name", S.medicineForm.name, inputs.name, null, true),
    "med-strength": fieldNode("med-strength", S.medicineForm.strength, inputs.strength, S.medicineForm.strengthHint, false),
    "med-dose": fieldNode("med-dose", S.medicineForm.dose, inputs.dose, S.medicineForm.doseHint, false),
    "med-route": fieldNode("med-route", S.medicineForm.route, inputs.route, S.medicineForm.routeHint, false),
    "med-frequency": fieldNode("med-frequency", S.medicineForm.frequency, inputs.frequency, S.medicineForm.frequencyHint, false),
    "med-directions": fieldNode("med-directions", S.medicineForm.directions, inputs.directions, S.medicineForm.directionsHint, false),
    "med-start": fieldNode("med-start", S.medicineForm.startDate, inputs.start, null, true),
    "med-stop": fieldNode("med-stop", S.medicineForm.stopDate, inputs.stop, S.medicineForm.stopDateHint, false),
    "med-note": fieldNode("med-note", S.medicineForm.note, inputs.note, null, false),
  };
  const values = () => ({ name: inputs.name.value, start: inputs.start.value, stop: inputs.stop.value });

  for (const key of ORDER) {
    fields[key].control.addEventListener("blur", () => fields[key].setError(check(key, values())));
  }
  fields["med-stop"].control.addEventListener("blur", () => fields["med-stop"].setError(check("med-stop", values())));

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "medicine-form" },
    ...["med-name", "med-strength", "med-dose", "med-route", "med-frequency", "med-directions", "med-start", "med-stop", "med-note"]
      .map((k) => fields[k].wrap),
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.medicineForm.save),
      linkButton(`#/patient/${id}?tab=${from}`, S.medicineForm.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const v = values();
    const errors = [];
    for (const key of ORDER) {
      const message = check(key, v);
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
      name: inputs.name.value.trim(),
      strength: inputs.strength.value.trim(),
      dose: inputs.dose.value.trim(),
      route: inputs.route.value.trim(),
      frequency: inputs.frequency.value.trim(),
      directions: inputs.directions.value.trim(),
      start: inputs.start.value,
      stop: inputs.stop.value || "",
      note: inputs.note.value.trim(),
    };
    try {
      mutate((state2) => {
        if (editing) {
          const m = state2.medicines.find((x) => x.id === mid);
          if (m) Object.assign(m, data);
        } else {
          state2.medicineSeq += 1;
          const newId = `MED-${String(state2.medicineSeq).padStart(4, "0")}`;
          state2.medicines.push({ id: newId, seq: state2.medicineSeq, patientId: id, ...data });
        }
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(data.directions ? S.medicineForm.saved : S.medicineForm.warnNoDirections);
    go(`/patient/${id}?tab=${from}`);
  });

  const node = frame(
    pageHead(title, { back: `#/patient/${id}?tab=${from}`, backLabel: S.patient.backLink }),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.patient, node, nav: "patients", form: true };
}
