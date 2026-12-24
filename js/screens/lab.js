// Lab history with inline SVG trend over a chosen date range and data table (C8), and the add-result
// form (several results per report, with an optional picture kept with the entry).
// Routes: #/patient/:id/lab/:test and #/patient/:id/labs/new[?test=key&image=id&from=tab].
// Threshold-free: no app-imposed low/high flags or reference bands.

import { S } from "../strings.js";
import { addDays, el, todayISO, fmtDate, isISODate, parseDecimal, formatNumber } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { button, field, errorSummary, pageHead, linkButton, emptyState, toast, notice } from "../ui.js";
import { LAB_CATEGORIES, LAB_CONTEXT_OPTIONS, LAB_TESTS, inRange, labContextLabel, labTest, labsFor, patientById, unitsOf } from "../domain.js";
import { PICTURE_ACCEPT, deletePicture, isUsablePicture, savePicture } from "../images.js";
import { go, queryParams } from "../router.js";
import { labPicture } from "./shared.js";

const SVG_NS = "http://www.w3.org/2000/svg";

const ORIGIN_TABS = ["overview", "labs", "medicines", "dialysis", "timeline"];
function originTab(q) {
  const raw = q.from === "medications" ? "medicines" : q.from;
  return ORIGIN_TABS.includes(raw) ? raw : "overview";
}

function svgEl(tag, attrs, text) {
  const node = document.createElementNS(SVG_NS, tag);
  for (const [k, v] of Object.entries(attrs || {})) node.setAttribute(k, String(v));
  if (text !== undefined) node.textContent = text;
  return node;
}

const H = 280;
const PAD = { l: 56, r: 16, t: 24, b: 44 };

// Hand-written threshold-free SVG trend. Colours come from CSS classes (tokens.css).
// The x axis spans from..to when the reader chose dates, otherwise first..last result.
function trendChart(test, unit, chronological, { from, to }) {
  // A narrower drawing on phones keeps the labels readable once the SVG is scaled to the screen.
  const W = window.matchMedia("(max-width: 719px)").matches ? 340 : 640;
  const first = from || chronological[0].date;
  const last = to || chronological[chronological.length - 1].date;
  const dayNum = (iso) => Date.parse(`${iso}T00:00:00Z`) / 86400000;
  const d0 = dayNum(first);
  const span = dayNum(last) - d0;
  const values = chronological.map((l) => l.value);
  const yMin = Math.min(...values);
  const yMax = Math.max(...values);
  const spread = yMax - yMin;
  const pad = spread > 0 ? spread * 0.15 : (Math.abs(yMax) * 0.1 || 1);
  const lo = yMin - pad;
  const hi = yMax + pad;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xOf = (iso) => (span === 0 ? PAD.l + plotW / 2 : PAD.l + ((dayNum(iso) - d0) / span) * plotW);
  const yOf = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * plotH;

  const svg = svgEl("svg", {
    class: "trend",
    viewBox: `0 0 ${W} ${H}`,
    role: "img",
    "aria-labelledby": "lab-chart-title",
    "aria-describedby": "lab-chart-desc",
    preserveAspectRatio: "xMidYMid meet",
  });
  svg.append(svgEl("title", { id: "lab-chart-title" }, `${S.lab.chartTitle}: ${test.name}`));
  svg.append(svgEl("desc", { id: "lab-chart-desc" }, S.lab.chartDescription(test.name, unit, chronological.length, fmtDate(first), fmtDate(last))));

  // Axes
  const tick = (attrs, text) => svg.append(svgEl("text", { class: "tick", "aria-hidden": "true", ...attrs }, text));
  svg.append(svgEl("line", { class: "axis", x1: PAD.l, y1: PAD.t, x2: PAD.l, y2: H - PAD.b, "aria-hidden": "true" }));
  svg.append(svgEl("line", { class: "axis", x1: PAD.l, y1: H - PAD.b, x2: W - PAD.r, y2: H - PAD.b, "aria-hidden": "true" }));
  tick({ x: PAD.l, y: 14 }, unit ? `${test.name} (${unit})` : test.name);
  tick({ x: PAD.l - 6, y: yOf(yMax) + 4, "text-anchor": "end" }, formatNumber(yMax));
  if (yMin !== yMax) tick({ x: PAD.l - 6, y: yOf(yMin) + 4, "text-anchor": "end" }, formatNumber(yMin));
  if (span === 0) {
    tick({ x: xOf(first), y: H - 26, "text-anchor": "middle" }, fmtDate(first));
  } else {
    tick({ x: PAD.l, y: H - 26 }, fmtDate(first));
    if (span > 2) tick({ x: PAD.l + plotW / 2, y: H - 26, "text-anchor": "middle" }, fmtDate(addDays(first, Math.round(span / 2))));
    tick({ x: W - PAD.r, y: H - 26, "text-anchor": "end" }, fmtDate(last));
  }
  tick({ x: PAD.l + plotW / 2, y: H - 6, "text-anchor": "middle" }, S.lab.axisDate);

  // Series
  if (chronological.length > 1) {
    svg.append(svgEl("polyline", {
      class: "series",
      fill: "none",
      points: chronological.map((l) => `${xOf(l.date).toFixed(1)},${yOf(l.value).toFixed(1)}`).join(" "),
      "aria-hidden": "true",
    }));
  }
  for (const lab of chronological) {
    const point = svgEl("circle", { class: "pt pt-neutral", cx: xOf(lab.date).toFixed(1), cy: yOf(lab.value).toFixed(1), r: 5, "aria-hidden": "true" });
    point.append(svgEl("title", null, `${fmtDate(lab.date)}: ${formatNumber(lab.value)} ${unit}`.trim()));
    svg.append(point);
  }
  return svg;
}

function resultTable(test, rowsNewestFirst) {
  return el("div", { class: "table-scroll" },
    el("table", { class: "data-table result-table" },
      el("caption", { class: "visually-hidden", text: S.lab.tableCaption }),
      el("thead", null, el("tr", null,
        el("th", { scope: "col", text: S.lab.colDate }),
        el("th", { scope: "col", text: S.lab.colResult }),
        el("th", { scope: "col", text: S.lab.colUnit }),
        el("th", { scope: "col", text: S.lab.colContext }),
        el("th", { scope: "col", text: S.lab.colRange }),
        el("th", { scope: "col", text: S.lab.colPicture }))),
      el("tbody", null, rowsNewestFirst.map((lab) => el("tr", null,
        el("td", null, el("time", { datetime: lab.date, text: fmtDate(lab.date) })),
        el("td", { text: formatNumber(lab.value) }),
        el("td", { text: lab.unit || test.unit || S.lab.rangeNotEntered }),
        el("td", { text: labContextLabel(lab.context) || S.lab.contextOptions.none }),
        el("td", { text: lab.referenceRange || S.lab.rangeNotEntered }),
        el("td", null, lab.imageId
          ? el("a", { class: "cell-link", href: `#/patient/${lab.patientId}/visit/${lab.date}`, "aria-label": `${S.lab.openPicture}: ${lab.imageId}`, text: S.lab.openPicture })
          : S.lab.noPicture))))));
}

const RANGE_DAYS = { 90: S.lab.range90, 180: S.lab.range180, 365: S.lab.range365 };

// Date range and unit controls with the trend and table they drive. Redraws in place, so focus stays.
function trendPanel(test, rows) {
  const today = todayISO();
  const units = unitsOf(rows);
  const preset = el("select", { class: "input" },
    el("option", { value: "all" }, S.lab.rangeAll),
    Object.entries(RANGE_DAYS).map(([days, label]) => el("option", { value: days }, label)),
    el("option", { value: "custom" }, S.lab.rangeCustom));
  const fromInput = el("input", { type: "date", class: "input" });
  const toInput = el("input", { type: "date", class: "input" });
  const unitSelect = el("select", { class: "input" }, units.map((u) => el("option", { value: u }, u || S.lab.noUnit)));
  const output = el("div", { class: "screen", "aria-live": "polite" });

  function draw() {
    const from = fromInput.value;
    const to = toInput.value;
    if (from && to && from > to) {
      output.replaceChildren(notice(S.lab.rangeInvalid, { kind: "warn" }));
      return;
    }
    const shown = rows.filter((l) => inRange(l.date, from, to));
    if (!shown.length) {
      output.replaceChildren(el("p", { class: "muted", text: S.lab.rangeEmpty }));
      return;
    }
    const unit = unitSelect.value;
    const plotted = shown.filter((l) => (l.unit || "") === unit).reverse();
    const hiddenCount = shown.length - plotted.length;
    output.replaceChildren(
      plotted.length ? el("div", { class: "chart-wrap" }, trendChart(test, unit, plotted, { from, to })) : el("p", { class: "muted", text: S.lab.rangeEmpty }),
      hiddenCount ? el("p", { class: "muted", text: S.lab.chartUnitNote(unit, hiddenCount) }) : "",
      resultTable(test, shown));
  }
  preset.addEventListener("change", () => {
    if (preset.value === "custom") { fromInput.focus(); return; }
    fromInput.value = preset.value === "all" ? "" : addDays(today, -Number(preset.value));
    toInput.value = preset.value === "all" ? "" : today;
    draw();
  });
  for (const input of [fromInput, toInput]) {
    input.addEventListener("input", () => {
      preset.value = "custom";
      draw();
    });
  }
  unitSelect.addEventListener("change", draw);
  draw();

  return el("section", { class: "section chart-card", "aria-labelledby": "chart-heading" },
    el("h2", { id: "chart-heading", class: "section-title", text: S.lab.chartTitle }),
    el("div", { class: "filter-grid" },
      field({ id: "trend-range", label: S.lab.rangeTitle, control: preset }).wrap,
      units.length > 1 ? field({ id: "trend-unit", label: S.lab.chartUnit, control: unitSelect }).wrap : null,
      field({ id: "trend-from", label: S.lab.rangeFrom, control: fromInput }).wrap,
      field({ id: "trend-to", label: S.lab.rangeTo, control: toInput }).wrap),
    output);
}

export function labHistoryScreen({ id, test: testKey }) {
  const state = store.get();
  const p = patientById(state, id);
  const test = labTest(testKey);
  if (!p || !test) {
    return {
      title: S.meta.titles.lab,
      node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  const rows = labsFor(state, id, testKey);
  const title = S.lab.historyTitle(test.name);
  const from = originTab(queryParams());
  const back = el("p", null, linkButton(`#/patient/${id}?tab=${from}`, S.lab.backToPatient, "secondary"));
  const add = p.archived ? null : linkButton(`#/patient/${id}/labs/new?test=${encodeURIComponent(testKey)}&from=${from}`, S.lab.addResult, "primary");

  const body = rows.length ? trendPanel(test, rows) : emptyState(S.lab.empty, null, null);

  const node = frame(
    pageHead(title, { back: `#/patient/${id}?tab=${from}`, backLabel: S.patient.backLink }),
    p.archived ? notice(S.patient.archivedBanner, { kind: "info" }) : null,
    add ? el("div", { class: "action-bar" }, add) : null,
    body,
    back,
  );
  return { title: S.meta.titles.lab, node, nav: "patients" };
}

// ---- Add lab result ---------------------------------------------------------

export function labFormScreen({ id }) {
  const state = store.get();
  const p = patientById(state, id);
  const from = originTab(queryParams());
  if (!p || p.archived) {
    return {
      title: S.meta.titles.lab,
      node: frame(pageHead(p ? S.labForm.title : S.patient.notFound, { back: `#/patient/${id}?tab=${from}`, backLabel: S.patient.backLink }),
        p ? notice(S.patient.archivedBanner, { kind: "info" }) : null),
      nav: "patients",
    };
  }
  const q = queryParams();
  // ?image=LIM-0001: encode values from a picture that is already saved.
  const savedImage = state.labImages.find((x) => x.id === q.image && x.patientId === id) || null;

  const dateInput = el("input", { type: "date", class: "input", max: todayISO(), "aria-required": "true", value: savedImage ? savedImage.date : "", readonly: Boolean(savedImage) });
  const contextSelect = el("select", { class: "input" },
    LAB_CONTEXT_OPTIONS.map((opt) => el("option", { value: opt.key }, opt.label)));
  const pictureInput = el("input", { type: "file", class: "input", accept: PICTURE_ACCEPT });
  const dateField = field({ id: "lab-date", label: S.labForm.dateTaken, control: dateInput, required: true });
  const contextField = field({ id: "lab-context", label: S.labForm.contextLabel, control: contextSelect, optionalText: S.common.optional });
  const pictureField = field({ id: "lab-picture", label: S.labForm.picture, control: pictureInput, hint: S.labForm.pictureHint, optionalText: S.common.optional });

  function checkDate() {
    if (!dateInput.value || !isISODate(dateInput.value)) return S.labForm.errDateRequired;
    return dateInput.value > todayISO() ? S.labForm.errDateFuture : "";
  }
  dateInput.addEventListener("blur", () => dateField.setError(checkDate()));

  // Result rows: one per test on the same report. Date, context and picture are shared.
  const rowList = el("div", { class: "form" });
  let rows = [];
  let rowCount = 0;
  function addRow(presetTest) {
    rowCount += 1;
    const n = rowCount;
    const suffix = n === 1 ? "" : `-${n}`;
    const testSelect = el("select", { class: "input", "aria-required": "true" },
      el("option", { value: "" }, ""),
      LAB_CATEGORIES.map((cat) =>
        el("optgroup", { label: cat.name },
          LAB_TESTS.filter((t) => t.category === cat.key).map((t) =>
            el("option", { value: t.key, selected: presetTest === t }, t.name)))));
    const resultInput = el("input", { type: "text", class: "input", inputmode: "decimal", autocomplete: "off", "aria-required": "true" });
    const unitDatalist = el("datalist", { id: `lab-unit-suggestions${suffix}` });
    const unitInput = el("input", { type: "text", class: "input", autocomplete: "off", list: unitDatalist.id });
    const rangeInput = el("input", { type: "text", class: "input", autocomplete: "off" });

    let lastAutoUnit = "";
    function updateUnitSuggestions(t) {
      unitDatalist.replaceChildren(...(t ? t.suggestedUnits : []).map((u) => el("option", { value: u })));
      const nextSuggested = t && t.suggestedUnits.length ? t.suggestedUnits[0] : "";
      const cur = unitInput.value.trim();
      if (!cur || cur === lastAutoUnit) unitInput.value = nextSuggested;
      lastAutoUnit = nextSuggested;
    }
    if (presetTest) updateUnitSuggestions(presetTest);

    const testField = field({ id: `lab-test${suffix}`, label: S.labForm.test, control: testSelect, required: true });
    const resultField = field({ id: `lab-result${suffix}`, label: S.labForm.result, control: resultInput, hint: S.labForm.resultHint, required: true });
    const check = {
      test: () => (testSelect.value ? "" : S.labForm.errTest),
      result: () => {
        const raw = resultInput.value.trim();
        if (!raw) return S.labForm.errResultRequired;
        return Number.isNaN(parseDecimal(raw)) ? S.labForm.errResultNumber : "";
      },
    };
    testSelect.addEventListener("change", () => {
      updateUnitSuggestions(labTest(testSelect.value));
      testField.setError("");
    });
    const row = {
      isBlank: () => !testSelect.value && !resultInput.value.trim() && !unitInput.value.trim() && !rangeInput.value.trim(),
      // required=false clears old messages on a blank row that will be ignored.
      validate(required) {
        const items = [];
        for (const [f, message] of [[testField, required ? check.test() : ""], [resultField, required ? check.result() : ""]]) {
          f.setError(message);
          if (message) items.push({ id: f.control.id, text: message });
        }
        return items;
      },
      read: () => ({ test: testSelect.value, value: parseDecimal(resultInput.value), unit: unitInput.value.trim(), referenceRange: rangeInput.value.trim() }),
    };
    testSelect.addEventListener("blur", () => { if (!row.isBlank()) testField.setError(check.test()); });
    resultInput.addEventListener("blur", () => { if (!row.isBlank()) resultField.setError(check.result()); });

    row.node = el("fieldset", { class: "fieldset" },
      el("legend", { text: S.labForm.rowTitle(n) }),
      el("div", { class: "form-row-2" }, testField.wrap, resultField.wrap),
      el("div", { class: "form-row-2" },
        field({ id: `lab-unit${suffix}`, label: S.labForm.unit, control: unitInput, hint: S.labForm.unitHint, optionalText: S.common.optional }).wrap,
        field({ id: `lab-range${suffix}`, label: S.labForm.rangeLabel, control: rangeInput, hint: S.labForm.rangeHint }).wrap),
      unitDatalist,
      n === 1 ? null : el("div", { class: "action-bar" }, button(S.labForm.removeRow, () => {
        rows = rows.filter((r) => r !== row);
        row.node.remove();
        addButton.focus();
      }, "secondary", { "aria-label": S.labForm.removeRowLabel(n) })));
    rows.push(row);
    rowList.append(row.node);
    return testSelect;
  }
  const addButton = button(S.labForm.addRow, () => addRow(null).focus());
  addRow(labTest(q.test));

  // Picture chosen now (file) or already saved (savedImage). Shown before saving.
  let file = null;
  let previewUrl = "";
  const preview = el("div", { class: "picture-preview", "aria-live": "polite" });
  function setPicture(next) {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = next ? URL.createObjectURL(next) : "";
    file = next;
    if (!next) pictureInput.value = "";
    preview.replaceChildren(...(next ? [
      el("p", { class: "field-label", text: S.labForm.picturePreview }),
      el("img", { src: previewUrl, alt: S.labForm.picturePreview }),
      button(S.labForm.pictureRemove, () => { setPicture(null); pictureInput.focus(); }),
    ] : []));
  }
  pictureInput.addEventListener("change", async () => {
    const candidate = pictureInput.files[0];
    if (!candidate) { setPicture(null); return; }
    const ok = await isUsablePicture(candidate);
    if (pictureInput.files[0] !== candidate) return; // another file was chosen meanwhile
    setPicture(ok ? candidate : null);
    pictureField.setError(ok ? "" : S.labForm.errPicture);
  });

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });
  const saveButton = el("button", { type: "submit", class: "btn btn-primary" }, S.labForm.save);

  const form = el("form", { class: "form", novalidate: true, id: "lab-form" },
    dateField.wrap,
    contextField.wrap,
    savedImage
      ? el("div", { class: "picture-preview" }, el("p", { class: "field-label", text: S.labForm.picturePreview }), labPicture(savedImage))
      : [pictureField.wrap, preview],
    rowList,
    el("div", { class: "action-bar" }, addButton),
    el("div", { class: "form-actions" },
      saveButton,
      linkButton(`#/patient/${id}?tab=${from}`, S.labForm.cancel, "secondary")));

  form.addEventListener("submit", async (event) => {
    event.preventDefault();
    if (saveButton.disabled) return;
    saveBox.replaceChildren();
    const filled = rows.filter((r) => !r.isBlank());
    const dateError = checkDate();
    dateField.setError(dateError);
    const errors = dateError ? [{ id: "lab-date", text: dateError }] : [];
    // Blank rows are ignored, but an entry needs at least one result or a new picture.
    for (const r of rows) errors.push(...r.validate(filled.includes(r) || (!filled.length && !file && r === rows[0])));
    if (errors.length) {
      const summary = errorSummary(errors, S.addPatient.summary(errors.length));
      summaryBox.replaceChildren(summary);
      summary.focus();
      return;
    }
    summaryBox.replaceChildren();
    const results = filled.map((r) => r.read());
    const date = dateInput.value;
    const context = contextSelect.value;
    saveButton.disabled = true;
    let blobKey = null;
    if (file) {
      try {
        blobKey = await savePicture(file);
      } catch (err) {
        console.error(err);
        saveButton.disabled = false;
        saveBox.replaceChildren(notice(S.labForm.errPictureSave, { kind: "warn" }));
        return;
      }
    }
    try {
      mutate((next) => {
        let imageId = savedImage ? savedImage.id : "";
        if (blobKey !== null) {
          next.labImageSeq += 1;
          imageId = `LIM-${String(next.labImageSeq).padStart(4, "0")}`;
          next.labImages.push({ id: imageId, seq: next.labImageSeq, patientId: id, date, blobKey });
        }
        for (const r of results) {
          next.labSeq += 1;
          next.labs.push({
            id: `LAB-${String(next.labSeq).padStart(4, "0")}`,
            seq: next.labSeq,
            patientId: id,
            category: labTest(r.test).category,
            ...r,
            date,
            context,
            imageId,
          });
        }
      });
    } catch (err) {
      if (blobKey !== null) deletePicture(blobKey).catch(console.error);
      saveButton.disabled = false;
      saveBox.replaceChildren(saveFailedNotice());
      if (!(err instanceof StorageFullError)) console.error(err);
      return;
    }
    toast(S.labForm.saved);
    go(`/patient/${id}?tab=${from}`);
  });

  const node = frame(
    pageHead(S.labForm.title, { back: `#/patient/${id}?tab=${from}`, backLabel: S.patient.backLink }),
    summaryBox,
    saveBox,
    form,
  );
  return { title: S.meta.titles.lab, node, nav: "patients", form: true, teardown: () => { if (previewUrl) URL.revokeObjectURL(previewUrl); } };
}
