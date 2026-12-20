// Add patient (C-add). Route #/patients/new. Validates on blur and submit (CR-16).

import { S } from "../strings.js";
import { el, todayISO, isISODate } from "../lib.js";
import { StorageFullError } from "../store.js";
import { frame, mutate, nextPatientId, saveFailedNotice } from "../data.js";
import { field, errorSummary, pageHead, linkButton, toast } from "../ui.js";
import { go } from "../router.js";

const PHONE_RE = /^09\d{2}-\d{3}-\d{4}$/;

function check(id, values, today) {
  switch (id) {
    case "pt-name":
      return values.name.trim() ? "" : S.addPatient.errName;
    case "pt-birth":
      if (!values.birthDate) return S.addPatient.errBirthDate;
      if (!isISODate(values.birthDate)) return S.addPatient.errBirthDate;
      return values.birthDate > today ? S.addPatient.errBirthDateFuture : "";
    case "pt-sex":
      return values.sex ? "" : S.addPatient.errSex;
    case "pt-phone":
      return !values.phone || PHONE_RE.test(values.phone) ? "" : S.addPatient.errPhone;
    default:
      return "";
  }
}

const FIELD_ORDER = ["pt-name", "pt-birth", "pt-sex", "pt-phone"];

export function addPatientScreen() {
  const today = todayISO();
  const nameInput = el("input", { type: "text", class: "input", autocomplete: "off", required: true, "aria-required": "true" });
  const birthInput = el("input", { type: "date", class: "input", max: today, required: true, "aria-required": "true" });
  const sexSelect = el("select", { class: "input", required: true, "aria-required": "true" },
    el("option", { value: "" }, ""),
    el("option", { value: "female" }, S.addPatient.sexFemale),
    el("option", { value: "male" }, S.addPatient.sexMale),
    el("option", { value: "notRecorded" }, S.addPatient.sexNotRecorded));
  const phoneInput = el("input", { type: "tel", class: "input", inputmode: "tel", autocomplete: "off" });
  const diagInput = el("input", { type: "text", class: "input", autocomplete: "off" });

  const fields = {
    "pt-name": field({ id: "pt-name", label: S.addPatient.name, control: nameInput, hint: S.addPatient.nameHint, required: true }),
    "pt-birth": field({ id: "pt-birth", label: S.addPatient.birthDate, control: birthInput, required: true }),
    "pt-sex": field({ id: "pt-sex", label: S.addPatient.sex, control: sexSelect, required: true }),
    "pt-phone": field({ id: "pt-phone", label: S.addPatient.phone, control: phoneInput, hint: S.addPatient.phoneHint }),
    "pt-diagnosis": field({ id: "pt-diagnosis", label: S.addPatient.diagnosis, control: diagInput, hint: S.addPatient.diagnosisHint }),
  };
  const valuesNow = () => ({
    name: nameInput.value,
    birthDate: birthInput.value,
    sex: sexSelect.value,
    phone: phoneInput.value.trim().replace(/\s+/g, "-"),
  });

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  for (const id of FIELD_ORDER) {
    fields[id].control.addEventListener("blur", () => {
      fields[id].setError(check(id, valuesNow(), todayISO()));
    });
  }

  const form = el("form", { class: "form", novalidate: true, id: "add-patient-form" },
    el("p", { class: "form-hint", text: S.addPatient.hint }),
    ...FIELD_ORDER.map((id) => fields[id].wrap),
    fields["pt-diagnosis"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.addPatient.save),
      linkButton("#/patients", S.addPatient.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const values = valuesNow();
    const errors = [];
    for (const id of FIELD_ORDER) {
      const message = check(id, values, todayISO());
      fields[id].setError(message);
      if (message) errors.push({ id, text: message });
    }
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    const record = {
      name: values.name.trim(),
      birthDate: values.birthDate,
      sex: values.sex,
      phone: values.phone,
      diagnosis: diagInput.value.trim(),
      allergies: "",
      modality: "",
      modalityNote: "",
    };
    let newId = null;
    try {
      mutate((state) => {
        state.patientSeq += 1;
        newId = nextPatientId(state.patientSeq);
        state.patients.push({ id: newId, seq: state.patientSeq, archived: false, ...record });
      });
    } catch (err) {
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(S.addPatient.added(record.name));
    go(`/patient/${newId}`);
  });

  const node = frame(
    pageHead(S.addPatient.title, { back: "#/patients", backLabel: S.common.back }),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.addPatient, node, nav: "patients", form: true };
}
