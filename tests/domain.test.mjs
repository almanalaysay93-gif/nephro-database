// Run: node --test tests/   (Node 22+; fictional data only)
import test from "node:test";
import assert from "node:assert/strict";
import { emptyState } from "../js/store.js";
import { chartDays, filterChartDays, labGrid, unitsOf } from "../js/domain.js";

function sample() {
  const lab = (seq, testKey, value, unit, date, patientId = "P1") => ({ id: `LAB-${seq}`, seq, patientId, test: testKey, value, unit, date });
  return {
    ...emptyState(),
    appointments: [
      { id: "A1", seq: 1, patientId: "P1", date: "2026-01-10", time: "09:00", status: "done", reason: "Follow-up" },
      { id: "A2", seq: 2, patientId: "P1", date: "2026-02-10", time: "09:00", status: "cancelled", reason: "" },
    ],
    chartEntries: [{ id: "N1", seq: 1, patientId: "P1", appointmentId: "A1", date: "2026-01-10", plan: "Repeat potassium" }],
    labs: [
      lab(1, "creatinine", 2, "mg/dL", "2026-01-10"),
      lab(2, "creatinine", 180, "µmol/L", "2026-03-01"),
      lab(3, "potassium", 5.1, "mmol/L", "2026-03-01"),
      lab(4, "potassium", 9, "mmol/L", "2026-03-02", "P2"),
    ],
  };
}

test("chart groups one patient's events by date, newest first, without cancelled visits", () => {
  const days = chartDays(sample(), "P1");
  assert.deepEqual(days.map((d) => [d.date, d.events.map((e) => e.kind)]), [
    ["2026-03-01", ["lab", "lab"]],
    ["2026-01-10", ["visit", "note", "lab"]],
  ]);
});

test("chart filters combine words, kind and inclusive dates", () => {
  const days = chartDays(sample(), "P1");
  const text = (ev) => (ev.kind === "note" ? ev.note.plan : ev.kind);
  const dates = (f) => filterChartDays(days, f, text).map((d) => d.date);
  assert.deepEqual(dates({ query: "POTASSIUM repeat" }), ["2026-01-10"]);
  assert.deepEqual(dates({ query: "potassium", kind: "labs" }), []);
  assert.deepEqual(dates({ from: "2026-01-10", to: "2026-01-10" }), ["2026-01-10"]);
  assert.deepEqual(dates({}), ["2026-03-01", "2026-01-10"]);
});

test("lab table is per patient, and units are kept apart", () => {
  const state = sample();
  const grid = labGrid(state, "P1");
  assert.deepEqual(grid.dates, ["2026-03-01", "2026-01-10"]);
  assert.deepEqual(grid.tests.map((t) => t.key), ["creatinine", "potassium"]);
  assert.deepEqual(grid.results("potassium", "2026-01-10"), []);
  assert.deepEqual(unitsOf(grid.results("creatinine", "2026-03-01").concat(grid.results("creatinine", "2026-01-10"))), ["µmol/L", "mg/dL"]);
});
