// Blank clinician-entered dialysis prescription demo drafts (HD and PD: CAPD / APD).
// Routes: #/patient/:id/dialysis/hd/new and #/patient/:id/dialysis/pd/new.
// Public-demo safety invariants: strictly demo drafts only, 100% blank on open,
// zero defaults, zero calculations, zero sign/issue/print controls, isolated from medication Rx.

import { S } from "../strings.js";
import { el, isISODate } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { badge, field, errorSummary, pageHead, linkButton, notice, toast } from "../ui.js";
import { nextDialysisVersion, patientById } from "../domain.js";
import { go } from "../router.js";

function safetyHeader() {
  return [
    el("p", { class: "rx-badge" }, badge(S.dialysis.draftBadge, "draft", "edit")),
    notice(S.dialysis.safetyBanner, { kind: "warn" }),
    el("p", { class: "muted", text: S.dialysis.blankNotice }),
  ];
}

function guardPatient(id, titleText) {
  const state = store.get();
  const p = patientById(state, id);
  if (!p) {
    return {
      blocked: {
        title: S.meta.titles.dialysisDraft,
        node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })),
        nav: "patients",
      },
    };
  }
  if (p.archived) {
    return {
      blocked: {
        title: S.meta.titles.dialysisDraft,
        node: frame(
          pageHead(titleText, { back: `#/patient/${id}?tab=dialysis`, backLabel: S.patient.backLink }),
          notice(S.patient.archivedBanner, { kind: "info" }),
        ),
        nav: "patients",
      },
    };
  }
  return { p };
}

function textInput() {
  return el("input", { type: "text", class: "input", autocomplete: "off", value: "" });
}

function wireExplicitNone(checkbox, detailInput) {
  checkbox.addEventListener("change", () => {
    if (checkbox.checked) {
      detailInput.value = "";
      detailInput.disabled = true;
    } else {
      detailInput.disabled = false;
    }
  });
}

function saveDialysisDraft(id, payload, saveBox) {
  try {
    mutate((next) => {
      next.dialysisSeq += 1;
      const version = nextDialysisVersion(next, id, payload.modality);
      next.dialysisDrafts.push({
        id: `DD-${String(next.dialysisSeq).padStart(4, "0")}`,
        seq: next.dialysisSeq,
        patientId: id,
        modality: payload.modality,
        pdSubtype: payload.pdSubtype || "",
        version,
        effectiveDate: payload.effectiveDate,
        savedAt: new Date().toISOString(),
        status: "demo-draft",
        note: payload.note,
        fields: payload.fields,
      });
    });
  } catch (err) {
    saveBox.replaceChildren(saveFailedNotice());
    if (!(err instanceof StorageFullError)) console.error(err);
    return false;
  }
  toast(S.dialysis.savedToast);
  go(`/patient/${id}?tab=dialysis`);
  return true;
}

// ---- Hemodialysis (HD) Draft Form ------------------------------------------

export function hdDraftFormScreen({ id }) {
  const { blocked } = guardPatient(id, S.dialysis.hdTitle);
  if (blocked) return blocked;

  const effectiveInput = el("input", { type: "date", class: "input", value: "", "aria-required": "true" });
  const scheduleInput = textInput();
  const durationInput = textInput();
  const accessInput = textInput();
  const dialyzerInput = textInput();
  const bloodFlowInput = textInput();
  const dialysateFlowInput = textInput();
  const bathInput = textInput();
  const tempInput = textInput();
  const targetWeightInput = textInput();
  const ufInput = textInput();
  const anticoagNone = el("input", { type: "checkbox", id: "hd-anticoag-none" });
  const anticoagDetails = textInput();
  const noteInput = el("textarea", { class: "input textarea", rows: "2" });

  wireExplicitNone(anticoagNone, anticoagDetails);

  const fields = {
    "hd-effective": field({ id: "hd-effective", label: S.dialysis.effectiveDate, control: effectiveInput, required: true }),
    "hd-schedule": field({ id: "hd-schedule", label: S.dialysis.hd.schedule, control: scheduleInput }),
    "hd-duration": field({ id: "hd-duration", label: S.dialysis.hd.duration, control: durationInput }),
    "hd-access": field({ id: "hd-access", label: S.dialysis.hd.access, control: accessInput }),
    "hd-dialyzer": field({ id: "hd-dialyzer", label: S.dialysis.hd.dialyzer, control: dialyzerInput }),
    "hd-qb": field({ id: "hd-qb", label: S.dialysis.hd.bloodFlow, control: bloodFlowInput }),
    "hd-qd": field({ id: "hd-qd", label: S.dialysis.hd.dialysateFlow, control: dialysateFlowInput }),
    "hd-bath": field({ id: "hd-bath", label: S.dialysis.hd.dialysateComposition, control: bathInput }),
    "hd-temp": field({ id: "hd-temp", label: S.dialysis.hd.dialysateTemp, control: tempInput }),
    "hd-target-wt": field({ id: "hd-target-wt", label: S.dialysis.hd.targetWeight, control: targetWeightInput }),
    "hd-uf": field({ id: "hd-uf", label: S.dialysis.hd.ufInstructions, control: ufInput }),
    "hd-anticoag-details": field({ id: "hd-anticoag-details", label: S.dialysis.hd.anticoagulationDetails, control: anticoagDetails }),
    "hd-note": field({ id: "hd-note", label: S.dialysis.note, control: noteInput }),
  };

  function hasAnyParam() {
    const texts = [
      scheduleInput.value, durationInput.value, accessInput.value, dialyzerInput.value,
      bloodFlowInput.value, dialysateFlowInput.value, bathInput.value, tempInput.value,
      targetWeightInput.value, ufInput.value, anticoagDetails.value,
    ];
    return anticoagNone.checked || texts.some((v) => v.trim() !== "");
  }

  function checkEffective() {
    return isISODate(effectiveInput.value) ? "" : S.dialysis.errEffectiveDate;
  }

  effectiveInput.addEventListener("blur", () => fields["hd-effective"].setError(checkEffective()));
  const paramInputs = [
    scheduleInput, durationInput, accessInput, dialyzerInput, bloodFlowInput,
    dialysateFlowInput, bathInput, tempInput, targetWeightInput, ufInput, anticoagDetails, anticoagNone,
  ];
  for (const inp of paramInputs) {
    inp.addEventListener("change", () => {
      if (hasAnyParam()) fields["hd-schedule"].setError("");
    });
  }

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "hd-draft-form" },
    fields["hd-effective"].wrap,
    el("div", { class: "form-row-2" }, fields["hd-schedule"].wrap, fields["hd-duration"].wrap),
    fields["hd-access"].wrap,
    fields["hd-dialyzer"].wrap,
    el("div", { class: "form-row-2" }, fields["hd-qb"].wrap, fields["hd-qd"].wrap),
    el("div", { class: "form-row-2" }, fields["hd-bath"].wrap, fields["hd-temp"].wrap),
    el("div", { class: "form-row-2" }, fields["hd-target-wt"].wrap, fields["hd-uf"].wrap),
    el("fieldset", { class: "fieldset" },
      el("legend", { text: S.dialysis.hd.anticoagulationLegend }),
      el("label", { class: "check-label", for: "hd-anticoag-none" },
        anticoagNone,
        el("span", { text: S.dialysis.hd.anticoagulationNone })),
      fields["hd-anticoag-details"].wrap),
    fields["hd-note"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.dialysis.saveDraft),
      linkButton(`#/patient/${id}?tab=dialysis`, S.dialysis.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const errors = [];
    const effErr = checkEffective();
    fields["hd-effective"].setError(effErr);
    if (effErr) errors.push({ id: "hd-effective", text: effErr });
    if (!hasAnyParam()) {
      fields["hd-schedule"].setError(S.dialysis.errAtLeastOneField);
      errors.push({ id: "hd-schedule", text: S.dialysis.errAtLeastOneField });
    } else {
      fields["hd-schedule"].setError("");
    }
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    saveDialysisDraft(id, {
      modality: "hd",
      pdSubtype: "",
      effectiveDate: effectiveInput.value,
      note: noteInput.value.trim(),
      fields: {
        schedule: scheduleInput.value.trim(),
        duration: durationInput.value.trim(),
        access: accessInput.value.trim(),
        dialyzer: dialyzerInput.value.trim(),
        bloodFlow: bloodFlowInput.value.trim(),
        dialysateFlow: dialysateFlowInput.value.trim(),
        dialysateComposition: bathInput.value.trim(),
        dialysateTemp: tempInput.value.trim(),
        targetWeight: targetWeightInput.value.trim(),
        ufInstructions: ufInput.value.trim(),
        anticoagulationNone: anticoagNone.checked,
        anticoagulationDetails: anticoagNone.checked ? "" : anticoagDetails.value.trim(),
      },
    }, saveBox);
  });

  const node = frame(
    pageHead(S.dialysis.hdTitle, { back: `#/patient/${id}?tab=dialysis`, backLabel: S.patient.backLink }),
    ...safetyHeader(),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.dialysisDraft, node, nav: "patients", form: true };
}

// ---- Peritoneal Dialysis (PD: CAPD / APD) Draft Form ----------------------

export function pdDraftFormScreen({ id }) {
  const { blocked } = guardPatient(id, S.dialysis.pdTitle);
  if (blocked) return blocked;

  const effectiveInput = el("input", { type: "date", class: "input", value: "", "aria-required": "true" });
  const radioCapd = el("input", { type: "radio", name: "pd-subtype", id: "pd-sub-capd", value: "capd" });
  const radioApd = el("input", { type: "radio", name: "pd-subtype", id: "pd-sub-apd", value: "apd" });
  const subtypeErr = el("p", { class: "field-error", id: "pd-subtype-error", hidden: true });

  // CAPD inputs
  const capdSchedule = textInput();
  const capdSolution = textInput();
  const capdFill = textInput();
  const capdDwell = textInput();
  const capdOvernightNone = el("input", { type: "checkbox", id: "capd-overnight-none" });
  const capdOvernightDetails = textInput();
  wireExplicitNone(capdOvernightNone, capdOvernightDetails);

  // APD inputs
  const apdDuration = textInput();
  const apdCycles = textInput();
  const apdFill = textInput();
  const apdTotal = textInput();
  const apdSolution = textInput();
  const apdLastFillNone = el("input", { type: "checkbox", id: "apd-lastfill-none" });
  const apdLastFillDetails = textInput();
  const apdDaytime = textInput();
  const apdTidal = textInput();
  wireExplicitNone(apdLastFillNone, apdLastFillDetails);

  const noteInput = el("textarea", { class: "input textarea", rows: "2" });

  const fields = {
    "pd-effective": field({ id: "pd-effective", label: S.dialysis.effectiveDate, control: effectiveInput, required: true }),
    "capd-schedule": field({ id: "capd-schedule", label: S.dialysis.capd.exchangeSchedule, control: capdSchedule }),
    "capd-solution": field({ id: "capd-solution", label: S.dialysis.capd.solutionStrength, control: capdSolution }),
    "capd-fill": field({ id: "capd-fill", label: S.dialysis.capd.fillVolume, control: capdFill }),
    "capd-dwell": field({ id: "capd-dwell", label: S.dialysis.capd.dwellTime, control: capdDwell }),
    "capd-overnight-details": field({ id: "capd-overnight-details", label: S.dialysis.capd.overnightDwellDetails, control: capdOvernightDetails }),
    "apd-duration": field({ id: "apd-duration", label: S.dialysis.apd.duration, control: apdDuration }),
    "apd-cycles": field({ id: "apd-cycles", label: S.dialysis.apd.cycles, control: apdCycles }),
    "apd-fill": field({ id: "apd-fill", label: S.dialysis.apd.fillVolume, control: apdFill }),
    "apd-total": field({ id: "apd-total", label: S.dialysis.apd.totalVolume, control: apdTotal }),
    "apd-solution": field({ id: "apd-solution", label: S.dialysis.apd.solution, control: apdSolution }),
    "apd-lastfill-details": field({ id: "apd-lastfill-details", label: S.dialysis.apd.lastFillDetails, control: apdLastFillDetails }),
    "apd-daytime": field({ id: "apd-daytime", label: S.dialysis.apd.daytimeExchange, control: apdDaytime }),
    "apd-tidal": field({ id: "apd-tidal", label: S.dialysis.apd.tidalSettings, control: apdTidal }),
    "pd-note": field({ id: "pd-note", label: S.dialysis.note, control: noteInput }),
  };

  const capdSet = el("fieldset", { class: "fieldset", hidden: true, disabled: true },
    el("legend", { text: S.dialysis.modalityCapd }),
    fields["capd-schedule"].wrap,
    fields["capd-solution"].wrap,
    el("div", { class: "form-row-2" }, fields["capd-fill"].wrap, fields["capd-dwell"].wrap),
    el("fieldset", { class: "fieldset" },
      el("legend", { text: S.dialysis.capd.overnightLegend }),
      el("label", { class: "check-label", for: "capd-overnight-none" },
        capdOvernightNone,
        el("span", { text: S.dialysis.capd.overnightDwellNone })),
      fields["capd-overnight-details"].wrap));

  const apdSet = el("fieldset", { class: "fieldset", hidden: true, disabled: true },
    el("legend", { text: S.dialysis.modalityApd }),
    el("div", { class: "form-row-2" }, fields["apd-duration"].wrap, fields["apd-cycles"].wrap),
    el("div", { class: "form-row-2" }, fields["apd-fill"].wrap, fields["apd-total"].wrap),
    fields["apd-solution"].wrap,
    el("fieldset", { class: "fieldset" },
      el("legend", { text: S.dialysis.apd.lastFillLegend }),
      el("label", { class: "check-label", for: "apd-lastfill-none" },
        apdLastFillNone,
        el("span", { text: S.dialysis.apd.lastFillNone })),
      fields["apd-lastfill-details"].wrap),
    fields["apd-daytime"].wrap,
    fields["apd-tidal"].wrap);

  function selectedSubtype() {
    if (radioCapd.checked) return "capd";
    if (radioApd.checked) return "apd";
    return "";
  }

  function setSubtypeError(msg) {
    if (msg) {
      subtypeErr.textContent = msg;
      subtypeErr.hidden = false;
    } else {
      subtypeErr.textContent = "";
      subtypeErr.hidden = true;
    }
  }

  function syncSubtypeVisibility() {
    const sub = selectedSubtype();
    capdSet.hidden = sub !== "capd";
    capdSet.disabled = sub !== "capd";
    apdSet.hidden = sub !== "apd";
    apdSet.disabled = sub !== "apd";
    if (sub) setSubtypeError("");
  }

  radioCapd.addEventListener("change", syncSubtypeVisibility);
  radioApd.addEventListener("change", syncSubtypeVisibility);

  function hasAnyParam(sub) {
    if (sub === "capd") {
      return capdOvernightNone.checked || [
        capdSchedule.value, capdSolution.value, capdFill.value, capdDwell.value, capdOvernightDetails.value,
      ].some((v) => v.trim() !== "");
    }
    if (sub === "apd") {
      return apdLastFillNone.checked || [
        apdDuration.value, apdCycles.value, apdFill.value, apdTotal.value,
        apdSolution.value, apdLastFillDetails.value, apdDaytime.value, apdTidal.value,
      ].some((v) => v.trim() !== "");
    }
    return false;
  }

  function checkEffective() {
    return isISODate(effectiveInput.value) ? "" : S.dialysis.errEffectiveDate;
  }
  effectiveInput.addEventListener("blur", () => fields["pd-effective"].setError(checkEffective()));

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "pd-draft-form" },
    fields["pd-effective"].wrap,
    el("fieldset", { class: "fieldset", "aria-describedby": "pd-subtype-error" },
      el("legend", null, S.dialysis.pdSubtypeLegend, el("span", { class: "field-req", text: ` ${S.common.required}` })),
      el("div", { class: "radio-group" },
        el("label", { class: "radio-label", for: "pd-sub-capd" }, radioCapd, el("span", { text: S.dialysis.modalityCapd })),
        el("label", { class: "radio-label", for: "pd-sub-apd" }, radioApd, el("span", { text: S.dialysis.modalityApd }))),
      subtypeErr),
    capdSet,
    apdSet,
    fields["pd-note"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.dialysis.saveDraft),
      linkButton(`#/patient/${id}?tab=dialysis`, S.dialysis.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const errors = [];
    const effErr = checkEffective();
    fields["pd-effective"].setError(effErr);
    if (effErr) errors.push({ id: "pd-effective", text: effErr });

    const sub = selectedSubtype();
    if (!sub) {
      setSubtypeError(S.dialysis.errPdSubtype);
      errors.push({ id: "pd-sub-capd", text: S.dialysis.errPdSubtype });
    } else {
      setSubtypeError("");
      if (!hasAnyParam(sub)) {
        const anchorId = sub === "capd" ? "capd-schedule" : "apd-duration";
        fields[anchorId].setError(S.dialysis.errAtLeastOneField);
        errors.push({ id: anchorId, text: S.dialysis.errAtLeastOneField });
      } else {
        fields["capd-schedule"].setError("");
        fields["apd-duration"].setError("");
      }
    }

    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();

    const draftFields = sub === "capd"
      ? {
        exchangeSchedule: capdSchedule.value.trim(),
        solutionStrength: capdSolution.value.trim(),
        fillVolume: capdFill.value.trim(),
        dwellTime: capdDwell.value.trim(),
        overnightDwellNone: capdOvernightNone.checked,
        overnightDwellDetails: capdOvernightNone.checked ? "" : capdOvernightDetails.value.trim(),
      }
      : {
        duration: apdDuration.value.trim(),
        cycles: apdCycles.value.trim(),
        fillVolume: apdFill.value.trim(),
        totalVolume: apdTotal.value.trim(),
        solution: apdSolution.value.trim(),
        lastFillNone: apdLastFillNone.checked,
        lastFillDetails: apdLastFillNone.checked ? "" : apdLastFillDetails.value.trim(),
        daytimeExchange: apdDaytime.value.trim(),
        tidalSettings: apdTidal.value.trim(),
      };

    saveDialysisDraft(id, {
      modality: "pd",
      pdSubtype: sub,
      effectiveDate: effectiveInput.value,
      note: noteInput.value.trim(),
      fields: draftFields,
    }, saveBox);
  });

  const node = frame(
    pageHead(S.dialysis.pdTitle, { back: `#/patient/${id}?tab=dialysis`, backLabel: S.patient.backLink }),
    ...safetyHeader(),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.dialysisDraft, node, nav: "patients", form: true };
}
