// Edit patient clinical summary (phone, diagnosis, allergies, modality, modality notes).
// Route: #/patient/:id/edit. Never fabricates NKDA or defaults allergies/modality.

import { S } from "../strings.js";
import { el } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { field, errorSummary, pageHead, linkButton, notice, toast } from "../ui.js";
import { MODALITY_OPTIONS, patientById } from "../domain.js";
import { go } from "../router.js";

const PHONE_RE = /^09\d{2}-\d{3}-\d{4}$/;

export function clinicalSummaryFormScreen({ id }) {
  const state = store.get();
  const p = patientById(state, id);
  if (!p) {
    return {
      title: S.meta.titles.clinicalSummary,
      node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  if (p.archived) {
    return {
      title: S.meta.titles.clinicalSummary,
      node: frame(
        pageHead(S.clinicalSummary.title, { back: `#/patient/${id}?tab=overview`, backLabel: S.patient.backLink }),
        notice(S.patient.archivedBanner, { kind: "info" }),
      ),
      nav: "patients",
    };
  }

  const phoneInput = el("input", {
    type: "tel",
    class: "input",
    inputmode: "tel",
    autocomplete: "off",
    value: p.phone || "",
  });
  const diagInput = el("input", {
    type: "text",
    class: "input",
    autocomplete: "off",
    value: p.diagnosis || "",
  });
  const allergiesInput = el("textarea", {
    class: "input textarea",
    rows: "2",
  }, p.allergies || "");
  const modalitySelect = el("select", { class: "input" },
    MODALITY_OPTIONS.map((opt) =>
      el("option", { value: opt.key, selected: (p.modality || "") === opt.key }, opt.label)));
  const modalityNoteInput = el("textarea", {
    class: "input textarea",
    rows: "2",
  }, p.modalityNote || "");

  const fields = {
    "cs-phone": field({ id: "cs-phone", label: S.clinicalSummary.phone, control: phoneInput, hint: S.clinicalSummary.phoneHint }),
    "cs-diagnosis": field({ id: "cs-diagnosis", label: S.clinicalSummary.diagnosis, control: diagInput, hint: S.clinicalSummary.diagnosisHint }),
    "cs-allergies": field({ id: "cs-allergies", label: S.clinicalSummary.allergies, control: allergiesInput, hint: S.clinicalSummary.allergiesHint }),
    "cs-modality": field({ id: "cs-modality", label: S.clinicalSummary.modality, control: modalitySelect }),
    "cs-modality-note": field({ id: "cs-modality-note", label: S.clinicalSummary.modalityNote, control: modalityNoteInput }),
  };

  function checkPhone() {
    const val = phoneInput.value.trim().replace(/\s+/g, "-");
    return !val || PHONE_RE.test(val) ? "" : S.addPatient.errPhone;
  }

  fields["cs-phone"].control.addEventListener("blur", () => {
    fields["cs-phone"].setError(checkPhone());
  });

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "clinical-summary-form" },
    fields["cs-phone"].wrap,
    fields["cs-diagnosis"].wrap,
    fields["cs-allergies"].wrap,
    fields["cs-modality"].wrap,
    fields["cs-modality-note"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.clinicalSummary.save),
      linkButton(`#/patient/${id}?tab=overview`, S.clinicalSummary.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const phoneErr = checkPhone();
    fields["cs-phone"].setError(phoneErr);
    if (phoneErr) {
      const summary = errorSummary([{ id: "cs-phone", text: phoneErr }], S.addPatient.summary(1));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    const nextValues = {
      phone: phoneInput.value.trim().replace(/\s+/g, "-"),
      diagnosis: diagInput.value.trim(),
      allergies: allergiesInput.value.trim(),
      modality: modalitySelect.value,
      modalityNote: modalityNoteInput.value.trim(),
    };
    try {
      mutate((next) => {
        const target = patientById(next, id);
        if (target) Object.assign(target, nextValues);
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(S.clinicalSummary.saved);
    go(`/patient/${id}?tab=overview`);
  });

  const node = frame(
    pageHead(S.clinicalSummary.title, { back: `#/patient/${id}?tab=overview`, backLabel: S.patient.backLink }),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.clinicalSummary, node, nav: "patients", form: true };
}
