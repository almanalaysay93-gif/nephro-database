// Record blood pressure and weight (blank by default).
// Route: #/patient/:id/vitals/new.

import { S } from "../strings.js";
import { el, todayISO, isISODate, parseDecimal } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { field, errorSummary, pageHead, linkButton, notice, toast } from "../ui.js";
import { LAB_CONTEXT_OPTIONS, patientById } from "../domain.js";
import { go } from "../router.js";

export function vitalsFormScreen({ id }) {
  const state = store.get();
  const p = patientById(state, id);
  if (!p) {
    return {
      title: S.meta.titles.vitals,
      node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  if (p.archived) {
    return {
      title: S.meta.titles.vitals,
      node: frame(
        pageHead(S.vitals.title, { back: `#/patient/${id}?tab=overview`, backLabel: S.patient.backLink }),
        notice(S.patient.archivedBanner, { kind: "info" }),
      ),
      nav: "patients",
    };
  }

  const today = todayISO();
  const sysInput = el("input", { type: "text", class: "input", inputmode: "numeric", autocomplete: "off" });
  const diaInput = el("input", { type: "text", class: "input", inputmode: "numeric", autocomplete: "off" });
  const weightInput = el("input", { type: "text", class: "input", inputmode: "decimal", autocomplete: "off" });
  const dryWeightInput = el("input", { type: "text", class: "input", inputmode: "decimal", autocomplete: "off" });
  const dateInput = el("input", { type: "date", class: "input", max: today, "aria-required": "true" });
  const contextSelect = el("select", { class: "input" },
    LAB_CONTEXT_OPTIONS.map((opt) => el("option", { value: opt.key }, opt.label)));

  const fields = {
    "vt-sys": field({ id: "vt-sys", label: S.vitals.systolic, control: sysInput }),
    "vt-dia": field({ id: "vt-dia", label: S.vitals.diastolic, control: diaInput }),
    "vt-weight": field({ id: "vt-weight", label: S.vitals.weight, control: weightInput, hint: S.vitals.decimalHint }),
    "vt-dry-weight": field({ id: "vt-dry-weight", label: S.vitals.dryWeight, control: dryWeightInput, hint: S.vitals.decimalHint }),
    "vt-date": field({ id: "vt-date", label: S.vitals.date, control: dateInput, required: true }),
    "vt-context": field({ id: "vt-context", label: S.vitals.context, control: contextSelect, optionalText: S.common.optional }),
  };

  function parsePositive(raw) {
    const n = parseDecimal(raw);
    return !Number.isNaN(n) && n > 0 ? n : NaN;
  }

  function validateField(key, onSubmit = false) {
    const sysRaw = sysInput.value.trim();
    const diaRaw = diaInput.value.trim();
    const wRaw = weightInput.value.trim();
    const dwRaw = dryWeightInput.value.trim();

    if (key === "vt-sys") {
      if (!sysRaw && diaRaw) return S.vitals.errSystolicPair;
      if (sysRaw && Number.isNaN(parsePositive(sysRaw))) return S.vitals.errBpRange;
      if (onSubmit && !sysRaw && !diaRaw && !wRaw) return S.vitals.errNeedBpOrWeight;
      return "";
    }
    if (key === "vt-dia") {
      if (!diaRaw && sysRaw) return S.vitals.errSystolicPair;
      if (diaRaw && Number.isNaN(parsePositive(diaRaw))) return S.vitals.errBpRange;
      return "";
    }
    if (key === "vt-weight") {
      if (wRaw && Number.isNaN(parsePositive(wRaw))) return S.vitals.errWeight;
      return "";
    }
    if (key === "vt-dry-weight") {
      if (dwRaw && Number.isNaN(parsePositive(dwRaw))) return S.vitals.errDryWeight;
      return "";
    }
    if (key === "vt-date") {
      if (!dateInput.value || !isISODate(dateInput.value)) return S.vitals.errDateRequired;
      return dateInput.value > todayISO() ? S.vitals.errDateFuture : "";
    }
    return "";
  }

  const ORDER = ["vt-sys", "vt-dia", "vt-weight", "vt-dry-weight", "vt-date"];
  for (const key of ORDER) {
    fields[key].control.addEventListener("blur", () => fields[key].setError(validateField(key, false)));
  }

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "vitals-form" },
    el("fieldset", { class: "fieldset" },
      el("legend", { text: S.vitals.bpLegend }),
      el("div", { class: "form-row-2" }, fields["vt-sys"].wrap, fields["vt-dia"].wrap)),
    el("div", { class: "form-row-2" }, fields["vt-weight"].wrap, fields["vt-dry-weight"].wrap),
    fields["vt-date"].wrap,
    fields["vt-context"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.vitals.save),
      linkButton(`#/patient/${id}?tab=overview`, S.vitals.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const errors = [];
    for (const key of ORDER) {
      const msg = validateField(key, true);
      fields[key].setError(msg);
      if (msg) errors.push({ id: key, text: msg });
    }
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    const sysRaw = sysInput.value.trim();
    const diaRaw = diaInput.value.trim();
    const wRaw = weightInput.value.trim();
    const dwRaw = dryWeightInput.value.trim();
    const record = {
      patientId: id,
      date: dateInput.value,
      context: contextSelect.value,
      systolic: sysRaw ? parsePositive(sysRaw) : null,
      diastolic: diaRaw ? parsePositive(diaRaw) : null,
      weight: wRaw ? parsePositive(wRaw) : null,
      dryWeight: dwRaw ? parsePositive(dwRaw) : null,
    };
    try {
      mutate((next) => {
        next.vitalSeq += 1;
        next.vitals.push({
          id: `VIT-${String(next.vitalSeq).padStart(4, "0")}`,
          seq: next.vitalSeq,
          ...record,
        });
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(S.vitals.saved);
    go(`/patient/${id}?tab=overview`);
  });

  const node = frame(
    pageHead(S.vitals.title, { back: `#/patient/${id}?tab=overview`, backLabel: S.patient.backLink }),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.vitals, node, nav: "patients", form: true };
}
