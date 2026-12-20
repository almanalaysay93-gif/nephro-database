// Lab history with inline SVG trend and data table (C8), and the add-result form.
// Routes: #/patient/:id/lab/:test and #/patient/:id/labs/new[?test=key&from=tab].
// Threshold-free: no app-imposed low/high flags or reference bands.

import { S } from "../strings.js";
import { el, todayISO, fmtDate, isISODate, parseDecimal, formatNumber } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { field, errorSummary, pageHead, linkButton, emptyState, toast, notice } from "../ui.js";
import { LAB_CATEGORIES, LAB_CONTEXT_OPTIONS, LAB_TESTS, labContextLabel, labTest, labsFor, patientById } from "../domain.js";
import { go, queryParams } from "../router.js";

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

const W = 640;
const H = 260;
const PAD = { l: 56, r: 16, t: 16, b: 36 };

// Hand-written threshold-free SVG trend. Colours come from CSS classes (tokens.css).
function trendChart(test, chronological, ids) {
  const first = chronological[0].date;
  const last = chronological[chronological.length - 1].date;
  const unitLabel = chronological[chronological.length - 1].unit || test.unit || "";
  const dayNum = (iso) => Date.UTC(...iso.split("-").map((n, i) => (i === 1 ? Number(n) - 1 : Number(n)))) / 86400000;
  const d0 = dayNum(first);
  const d1 = dayNum(last);
  const span = Math.max(d1 - d0, 1);
  const values = chronological.map((l) => l.value);
  const yMin = Math.min(...values);
  const yMax = Math.max(...values);
  const spread = yMax - yMin;
  const pad = spread > 0 ? spread * 0.15 : (Math.abs(yMax) * 0.1 || 1);
  const lo = yMin - pad;
  const hi = yMax + pad;
  const plotW = W - PAD.l - PAD.r;
  const plotH = H - PAD.t - PAD.b;
  const xOf = (iso) => (chronological.length === 1 ? PAD.l + plotW / 2 : PAD.l + ((dayNum(iso) - d0) / span) * plotW);
  const yOf = (v) => PAD.t + (1 - (v - lo) / (hi - lo)) * plotH;

  const svg = svgEl("svg", {
    class: "trend",
    viewBox: `0 0 ${W} ${H}`,
    role: "img",
    "aria-labelledby": ids.title,
    "aria-describedby": ids.desc,
    preserveAspectRatio: "xMidYMid meet",
  });
  svg.append(svgEl("title", { id: ids.title }, `${S.lab.chartTitle}: ${test.name}`));
  svg.append(svgEl("desc", { id: ids.desc }, S.lab.chartDescription(test.name, unitLabel, chronological.length, fmtDate(first), fmtDate(last))));

  // Axes
  svg.append(svgEl("line", { class: "axis", x1: PAD.l, y1: PAD.t, x2: PAD.l, y2: H - PAD.b, "aria-hidden": "true" }));
  svg.append(svgEl("line", { class: "axis", x1: PAD.l, y1: H - PAD.b, x2: W - PAD.r, y2: H - PAD.b, "aria-hidden": "true" }));
  svg.append(svgEl("text", { class: "tick", x: PAD.l - 6, y: yOf(yMax) + 4, "text-anchor": "end", "aria-hidden": "true" }, formatNumber(yMax)));
  if (yMin !== yMax) {
    svg.append(svgEl("text", { class: "tick", x: PAD.l - 6, y: yOf(yMin) + 4, "text-anchor": "end", "aria-hidden": "true" }, formatNumber(yMin)));
  }
  svg.append(svgEl("text", { class: "tick", x: PAD.l, y: H - 10, "aria-hidden": "true" }, fmtDate(first)));
  if (chronological.length > 1 && last !== first) {
    svg.append(svgEl("text", { class: "tick", x: W - PAD.r, y: H - 10, "text-anchor": "end", "aria-hidden": "true" }, fmtDate(last)));
  }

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
    const x = xOf(lab.date);
    const y = yOf(lab.value);
    svg.append(svgEl("circle", { class: "pt pt-neutral", cx: x.toFixed(1), cy: y.toFixed(1), r: 5, "aria-hidden": "true" }));
  }
  return svg;
}

function resultTable(test, rowsNewestFirst) {
  return el("div", { class: "table-scroll" },
    el("table", { class: "data-table" },
      el("caption", { class: "visually-hidden", text: S.lab.tableCaption }),
      el("thead", null, el("tr", null,
        el("th", { scope: "col", text: S.lab.colDate }),
        el("th", { scope: "col", text: S.lab.colResult }),
        el("th", { scope: "col", text: S.lab.colUnit }),
        el("th", { scope: "col", text: S.lab.colContext }),
        el("th", { scope: "col", text: S.lab.colRange }))),
      el("tbody", null, rowsNewestFirst.map((lab) => el("tr", null,
        el("td", null, el("time", { datetime: lab.date, text: fmtDate(lab.date) })),
        el("td", { text: formatNumber(lab.value) }),
        el("td", { text: lab.unit || test.unit || S.lab.rangeNotEntered }),
        el("td", { text: labContextLabel(lab.context) || S.lab.contextOptions.none }),
        el("td", { text: lab.referenceRange || S.lab.rangeNotEntered }))))));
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

  let body;
  if (rows.length === 0) {
    body = emptyState(S.lab.empty, null, null);
  } else {
    const chronological = rows.slice().reverse();
    const chart = trendChart(test, chronological, { title: "lab-chart-title", desc: "lab-chart-desc" });
    body = el("div", { class: "screen" },
      el("section", { class: "section chart-card", "aria-labelledby": "chart-heading" },
        el("h2", { id: "chart-heading", class: "section-title", text: S.lab.chartTitle }),
        el("div", { class: "chart-wrap" }, chart)),
      el("section", { class: "section" }, resultTable(test, rows)));
  }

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
  const today = todayISO();
  const preset = queryParams().test;
  const presetTest = labTest(preset);

  const testSelect = el("select", { class: "input", required: true, "aria-required": "true" },
    el("option", { value: "" }, ""),
    LAB_CATEGORIES.map((cat) =>
      el("optgroup", { label: cat.name },
        LAB_TESTS.filter((t) => t.category === cat.key).map((t) =>
          el("option", { value: t.key, selected: presetTest && presetTest.key === t.key }, t.name)))));

  const resultInput = el("input", { type: "text", class: "input", inputmode: "decimal", autocomplete: "off", "aria-required": "true" });
  const unitListId = "lab-unit-suggestions";
  const unitDatalist = el("datalist", { id: unitListId });
  const unitInput = el("input", { type: "text", class: "input", autocomplete: "off", list: unitListId });
  const dateInput = el("input", { type: "date", class: "input", max: today, "aria-required": "true" });
  const rangeInput = el("input", { type: "text", class: "input", autocomplete: "off" });
  const contextSelect = el("select", { class: "input" },
    LAB_CONTEXT_OPTIONS.map((opt) => el("option", { value: opt.key }, opt.label)));

  let lastAutoUnit = "";
  function updateUnitSuggestions(t) {
    unitDatalist.replaceChildren(...(t ? t.suggestedUnits : []).map((u) => el("option", { value: u })));
    const nextSuggested = t && t.suggestedUnits.length ? t.suggestedUnits[0] : "";
    const cur = unitInput.value.trim();
    if (!cur || cur === lastAutoUnit) {
      unitInput.value = nextSuggested;
    }
    lastAutoUnit = nextSuggested;
  }

  if (presetTest) updateUnitSuggestions(presetTest);

  testSelect.addEventListener("change", () => {
    updateUnitSuggestions(labTest(testSelect.value));
  });

  const fields = {
    "lab-test": field({ id: "lab-test", label: S.labForm.test, control: testSelect, required: true }),
    "lab-result": field({ id: "lab-result", label: S.labForm.result, control: resultInput, hint: S.labForm.resultHint, required: true }),
    "lab-unit": field({ id: "lab-unit", label: S.labForm.unit, control: unitInput, hint: S.labForm.unitHint, optionalText: S.common.optional }),
    "lab-date": field({ id: "lab-date", label: S.labForm.dateTaken, control: dateInput, required: true }),
    "lab-range": field({ id: "lab-range", label: S.labForm.rangeLabel, control: rangeInput, hint: S.labForm.rangeHint }),
    "lab-context": field({ id: "lab-context", label: S.labForm.contextLabel, control: contextSelect, optionalText: S.common.optional }),
  };

  function check(key) {
    if (key === "lab-test") return testSelect.value ? "" : S.labForm.errTest;
    if (key === "lab-result") {
      const raw = resultInput.value.trim();
      if (!raw) return S.labForm.errResultRequired;
      return Number.isNaN(parseDecimal(raw)) ? S.labForm.errResultNumber : "";
    }
    if (key === "lab-date") {
      if (!dateInput.value || !isISODate(dateInput.value)) return S.labForm.errDateRequired;
      return dateInput.value > todayISO() ? S.labForm.errDateFuture : "";
    }
    return "";
  }
  const ORDER = ["lab-test", "lab-result", "lab-date"];
  for (const key of ORDER) {
    fields[key].control.addEventListener("blur", () => fields[key].setError(check(key)));
  }

  const summaryBox = el("div", { class: "summary-box" });
  const saveBox = el("div", { class: "summary-box", "aria-live": "polite" });

  const form = el("form", { class: "form", novalidate: true, id: "lab-form" },
    fields["lab-test"].wrap,
    fields["lab-result"].wrap,
    fields["lab-unit"].wrap,
    unitDatalist,
    fields["lab-date"].wrap,
    fields["lab-range"].wrap,
    fields["lab-context"].wrap,
    el("div", { class: "form-actions" },
      el("button", { type: "submit", class: "btn btn-primary" }, S.labForm.save),
      linkButton(`#/patient/${id}?tab=${from}`, S.labForm.cancel, "secondary")));

  form.addEventListener("submit", (event) => {
    event.preventDefault();
    saveBox.replaceChildren();
    const errors = [];
    for (const key of ORDER) {
      const message = check(key);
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
    const testKey = testSelect.value;
    const t = labTest(testKey);
    const value = parseDecimal(resultInput.value);
    const unit = unitInput.value.trim();
    const date = dateInput.value;
    const referenceRange = rangeInput.value.trim();
    const context = contextSelect.value;
    try {
      mutate((next) => {
        next.labSeq += 1;
        next.labs.push({
          id: `LAB-${String(next.labSeq).padStart(4, "0")}`,
          seq: next.labSeq,
          patientId: id,
          category: t ? t.category : "",
          test: testKey,
          value,
          unit,
          date,
          referenceRange,
          context,
        });
      });
    } catch (err) {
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
  return { title: S.meta.titles.lab, node, nav: "patients", form: true };
}
