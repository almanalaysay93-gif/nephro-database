// Laboratory request: tick-list form (#/patient/:id/labrequest/new) and its printable
// checklist (#/labrequest/:rid). A saved request is a fixed copy, like an issued prescription.

import { S } from "../strings.js";
import { el, todayISO, fmtDate, isISODate } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { errorSummary, field, linkButton, notice, pageHead, toast } from "../ui.js";
import { LAB_CATEGORIES, LAB_TESTS, patientById } from "../domain.js";
import { go } from "../router.js";
import { ageSex, printScreen } from "./printDoc.js";
import { demoHeader } from "./shared.js";

export function labRequestFormScreen({ id }) {
  const p = patientById(store.get(), id);
  const back = `#/patient/${id}?tab=labs`;
  if (!p || p.archived) {
    return {
      title: S.meta.titles.labRequest,
      node: frame(pageHead(p ? S.labRequest.formTitle : S.patient.notFound, { back: p ? back : "#/patients", backLabel: S.common.back }),
        p ? notice(S.patient.archivedBanner, { kind: "info" }) : null),
      nav: "patients",
    };
  }

  const dateInput = el("input", { type: "date", class: "input", value: todayISO(), "aria-required": "true" });
  const otherInput = el("input", { type: "text", class: "input", autocomplete: "off" });
  const notesInput = el("textarea", { class: "input textarea", rows: "2" });
  const boxes = LAB_TESTS.map((t) => ({ test: t, box: el("input", { type: "checkbox", id: `lr-${t.key}` }) }));
  const dateField = field({ id: "lr-date", label: S.labRequest.date, control: dateInput, required: true });
  const otherField = field({ id: "lr-other", label: S.labRequest.other, control: otherInput, hint: S.labRequest.otherHint });
  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "lab-request-form" },
    dateField.wrap,
    el("h2", { class: "section-title", text: S.labRequest.tests }),
    LAB_CATEGORIES.map((cat) => el("fieldset", { class: "fieldset" },
      el("legend", { text: cat.name }),
      el("div", { class: "check-grid" }, boxes.filter(({ test }) => test.category === cat.key).map(({ test, box }) =>
        el("label", { class: "check-label", for: box.id }, box, el("span", { text: test.name })))))),
    otherField.wrap,
    field({ id: "lr-notes", label: S.labRequest.notes, control: notesInput }).wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.labRequest.save),
      linkButton(back, S.labRequest.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const tests = boxes.filter(({ box }) => box.checked).map(({ test }) => test.key);
    const other = otherInput.value.trim();
    const errors = [];
    const dateError = isISODate(dateInput.value) ? "" : S.labRequest.errDate;
    dateField.setError(dateError);
    if (dateError) errors.push({ id: "lr-date", text: dateError });
    if (!tests.length && !other) errors.push({ id: boxes[0].box.id, text: S.labRequest.errTests });
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    let rid;
    try {
      rid = mutate((next) => {
        const person = patientById(next, id);
        next.labRequestSeq += 1;
        const record = {
          id: `LRQ-${String(next.labRequestSeq).padStart(4, "0")}`,
          seq: next.labRequestSeq,
          patientId: id,
          patientName: person.name,
          patientBirthDate: person.birthDate,
          patientSex: person.sex,
          diagnosis: person.diagnosis,
          date: dateInput.value,
          tests,
          other,
          notes: notesInput.value.trim(),
          header: demoHeader(),
        };
        next.labRequests.push(record);
        return record.id;
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(S.labRequest.saved);
    go(`/labrequest/${rid}`);
  });

  const node = frame(pageHead(S.labRequest.formTitle, { back, backLabel: S.lab.backToPatient }), summaryBox, saveBox, form);
  return { title: S.meta.titles.labRequest, node, nav: "patients", form: true };
}

function checkItem(name, requested) {
  return el("li", { class: requested ? "is-requested" : null },
    el("span", { class: "tick-box", role: "img", "aria-label": requested ? S.labRequest.requested : S.labRequest.notRequested }, requested ? "✓" : ""),
    el("span", { text: name }));
}

export function labRequestScreen({ rid }) {
  const r = store.get().labRequests.find((x) => x.id === rid);
  if (!r) {
    return {
      title: S.meta.titles.labRequest,
      node: frame(pageHead(S.labRequest.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  const others = r.other.split(",").map((x) => x.trim()).filter(Boolean);
  const group = (name, items) => el("section", { class: "check-group" }, el("h3", { text: name }), el("ul", null, items));
  return printScreen({
    docType: "labrequest",
    metaTitle: S.meta.titles.labRequest,
    title: S.labRequest.number(r.id),
    back: `#/patient/${r.patientId}?tab=labs`,
    header: r.header,
    banner: S.labRequest.banner,
    footer: `${S.labRequest.number(r.id)} · ${r.patientName}`,
    meta: [
      [S.rx.fieldPatient, r.patientName],
      [S.rx.fieldPatientId, r.patientId],
      [S.rx.fieldAgeSex, ageSex(r.patientBirthDate, r.patientSex, r.date)],
      [S.labRequest.fieldDate, fmtDate(r.date)],
      [S.labRequest.fieldDiagnosis, r.diagnosis],
      [S.labRequest.fieldNotes, r.notes],
    ],
    body: [
      el("h2", { class: "section-title", text: S.labRequest.docTitle }),
      el("div", { class: "check-sheet" },
        LAB_CATEGORIES.map((cat) => group(cat.name,
          LAB_TESTS.filter((t) => t.category === cat.key).map((t) => checkItem(t.name, r.tests.includes(t.key))))),
        others.length ? group(S.labRequest.otherShort, others.map((name) => checkItem(name, true))) : null),
    ],
  });
}
