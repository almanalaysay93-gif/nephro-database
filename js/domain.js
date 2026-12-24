// Domain rules: lab tests, flags, active medicines, timeline, reminders,
// prescription draft (fingerprint, invalidation, selection) and issuing.
// Rules: ROUND2_CONTRACT sections 2 and 3, UX_STATES section 5 (RX-01..RX-27).

import { S } from "./strings.js";
import { addDays, deepFreeze, fmtDate, hashString, todayISO } from "./lib.js";

export const LAB_CATEGORIES = [
  { key: "kidneyFunction", name: S.lab.categories.kidneyFunction },
  { key: "electrolytes", name: S.lab.categories.electrolytes },
  { key: "anemiaIron", name: S.lab.categories.anemiaIron },
  { key: "mineralBone", name: S.lab.categories.mineralBone },
  { key: "dialysisMonitoring", name: S.lab.categories.dialysisMonitoring },
];

// Threshold-free nephrology lab catalog. Suggested units assist entry only and remain editable.
export const LAB_TESTS = [
  // Kidney function (5)
  { key: "creatinine", category: "kidneyFunction", name: S.lab.testCreatinine, suggestedUnits: ["µmol/L", "mg/dL"] },
  { key: "egfr", category: "kidneyFunction", name: S.lab.testEgfr, suggestedUnits: ["mL/min/1.73m²"] },
  { key: "bun", category: "kidneyFunction", name: S.lab.testBun, suggestedUnits: ["mmol/L", "mg/dL"] },
  { key: "uacr", category: "kidneyFunction", name: S.lab.testUacr, suggestedUnits: ["mg/mmol", "mg/g"] },
  { key: "urineProtein", category: "kidneyFunction", name: S.lab.testUrineProtein, suggestedUnits: ["g/24h", "g/L", "mg/dL"] },
  // Electrolytes (4)
  { key: "potassium", category: "electrolytes", name: S.lab.testPotassium, suggestedUnits: ["mmol/L", "mEq/L"] },
  { key: "sodium", category: "electrolytes", name: S.lab.testSodium, suggestedUnits: ["mmol/L", "mEq/L"] },
  { key: "bicarbonate", category: "electrolytes", name: S.lab.testBicarbonate, suggestedUnits: ["mmol/L", "mEq/L"] },
  { key: "chloride", category: "electrolytes", name: S.lab.testChloride, suggestedUnits: ["mmol/L", "mEq/L"] },
  // Anemia & iron (4)
  { key: "haemoglobin", category: "anemiaIron", name: S.lab.testHaemoglobin, suggestedUnits: ["g/L", "g/dL"] },
  { key: "ferritin", category: "anemiaIron", name: S.lab.testFerritin, suggestedUnits: ["µg/L", "ng/mL"] },
  { key: "tsat", category: "anemiaIron", name: S.lab.testTsat, suggestedUnits: ["%"] },
  { key: "iron", category: "anemiaIron", name: S.lab.testIron, suggestedUnits: ["µmol/L", "µg/dL"] },
  // Mineral-bone (5)
  { key: "phosphate", category: "mineralBone", name: S.lab.testPhosphate, suggestedUnits: ["mmol/L", "mg/dL"] },
  { key: "calcium", category: "mineralBone", name: S.lab.testCalcium, suggestedUnits: ["mmol/L", "mg/dL"] },
  { key: "pth", category: "mineralBone", name: S.lab.testPth, suggestedUnits: ["pmol/L", "pg/mL"] },
  { key: "vitd", category: "mineralBone", name: S.lab.testVitd, suggestedUnits: ["nmol/L", "ng/mL"] },
  { key: "alp", category: "mineralBone", name: S.lab.testAlp, suggestedUnits: ["U/L"] },
  // Dialysis monitoring (5)
  { key: "albumin", category: "dialysisMonitoring", name: S.lab.testAlbumin, suggestedUnits: ["g/L", "g/dL"] },
  { key: "urr", category: "dialysisMonitoring", name: S.lab.testUrr, suggestedUnits: ["%"] },
  { key: "ktv", category: "dialysisMonitoring", name: S.lab.testKtv, suggestedUnits: ["ratio"] },
  { key: "urineVolume", category: "dialysisMonitoring", name: S.lab.testUrineVolume, suggestedUnits: ["mL/24h", "mL"] },
  { key: "effluentWbc", category: "dialysisMonitoring", name: S.lab.testEffluentWbc, suggestedUnits: ["cells/µL", "×10⁶/L"] },
].map((t) => ({ ...t, unit: t.suggestedUnits[0] }));

export const LAB_CONTEXT_OPTIONS = [
  { key: "", label: S.lab.contextOptions.none },
  { key: "pre", label: S.lab.contextOptions.pre },
  { key: "post", label: S.lab.contextOptions.post },
  { key: "interdialytic", label: S.lab.contextOptions.interdialytic },
];

export function labContextLabel(key) {
  if (key === "pre") return S.lab.contextOptions.pre;
  if (key === "post") return S.lab.contextOptions.post;
  if (key === "interdialytic") return S.lab.contextOptions.interdialytic;
  return "";
}

export const MODALITY_OPTIONS = [
  { key: "", label: S.patient.modalities[""] },
  { key: "ckd", label: S.patient.modalities.ckd },
  { key: "hd", label: S.patient.modalities.hd },
  { key: "capd", label: S.patient.modalities.capd },
  { key: "apd", label: S.patient.modalities.apd },
  { key: "transplant", label: S.patient.modalities.transplant },
  { key: "conservative", label: S.patient.modalities.conservative },
];

export function modalityLabel(key) {
  return S.patient.modalities[key || ""] || key || S.patient.overview.notRecorded;
}

export function labTest(key) {
  return LAB_TESTS.find((t) => t.key === key) || null;
}

export function patientById(state, id) {
  return state.patients.find((p) => p.id === id) || null;
}

export function medicineActive(m, today) {
  return m.start <= today && (!m.stop || m.stop > today);
}

// Active medicines for a patient, in the order they were added (A-R2).
export function activeMedicines(state, patientId, today) {
  return state.medicines.filter((m) => m.patientId === patientId && medicineActive(m, today));
}

export function latestLabs(state, patientId) {
  const byTest = new Map();
  for (const lab of state.labs.filter((l) => l.patientId === patientId)) {
    const current = byTest.get(lab.test);
    if (!current || lab.date > current.date || (lab.date === current.date && lab.seq > current.seq)) {
      byTest.set(lab.test, lab);
    }
  }
  return LAB_TESTS.filter((t) => byTest.has(t.key)).map((t) => ({ test: t, lab: byTest.get(t.key) }));
}

export function labsFor(state, patientId, testKey) {
  return state.labs
    .filter((l) => l.patientId === patientId && l.test === testKey)
    .sort((a, b) => (b.date < a.date ? -1 : b.date > a.date ? 1 : b.seq - a.seq));
}

// Distinct units used by these results, newest first. Results in different units must never share
// one trend axis (Creatinine 2 mg/dL and 177 µmol/L are the same value).
export function unitsOf(labsNewestFirst) {
  return [...new Set(labsNewestFirst.map((l) => l.unit || ""))];
}

export function inRange(iso, from, to) {
  return (!from || iso >= from) && (!to || iso <= to);
}

// Results table: dates newest first across, tests (catalog order) down. results(test, date) -> labs.
export function labGrid(state, patientId) {
  const labs = state.labs.filter((l) => l.patientId === patientId);
  return {
    dates: [...new Set(labs.map((l) => l.date))].sort().reverse(),
    tests: LAB_TESTS.filter((t) => labs.some((l) => l.test === t.key)),
    results: (testKey, date) => labs.filter((l) => l.test === testKey && l.date === date).sort((a, b) => a.seq - b.seq),
  };
}

const newestFirst = (a, b) => (a.date !== b.date ? (a.date < b.date ? 1 : -1) : b.seq - a.seq);

export function labImagesFor(state, patientId) {
  return state.labImages.filter((x) => x.patientId === patientId).sort(newestFirst);
}

export function labRequestsFor(state, patientId) {
  return state.labRequests.filter((x) => x.patientId === patientId).sort(newestFirst);
}

export function nextAppointment(state, patientId, today) {
  const upcoming = state.appointments
    .filter((a) => a.patientId === patientId && a.status === "scheduled" && a.date >= today)
    .sort((a, b) => (a.date + a.time < b.date + b.time ? -1 : 1));
  return upcoming[0] || null;
}

export function lastPrescription(state, patientId) {
  const list = state.prescriptions.filter((rx) => rx.patientId === patientId);
  return list.length ? list[list.length - 1] : null;
}

export function dialysisDraftsFor(state, patientId, modality = null) {
  const list = Array.isArray(state.dialysisDrafts) ? state.dialysisDrafts : [];
  return list
    .filter((d) => d.patientId === patientId && (!modality || d.modality === modality))
    .slice()
    .sort((a, b) => (b.version !== a.version ? b.version - a.version : b.seq - a.seq));
}

export function latestDialysisDraft(state, patientId, modality) {
  return dialysisDraftsFor(state, patientId, modality)[0] || null;
}

export function nextDialysisVersion(state, patientId, modality) {
  const existing = dialysisDraftsFor(state, patientId, modality);
  return existing.length ? Math.max(...existing.map((d) => d.version || 0)) + 1 : 1;
}

export function vitalsFor(state, patientId) {
  const list = Array.isArray(state.vitals) ? state.vitals : [];
  return list
    .filter((v) => v.patientId === patientId)
    .slice()
    .sort((a, b) => (b.date < a.date ? -1 : b.date > a.date ? 1 : b.seq - a.seq));
}

export function latestVitals(state, patientId) {
  return vitalsFor(state, patientId)[0] || null;
}

// Timeline, newest first (C5). Date-based events only.
export function timelineFor(state, patientId) {
  const events = [];
  for (const lab of state.labs.filter((l) => l.patientId === patientId)) {
    const t = labTest(lab.test);
    events.push({ date: lab.date, seq: lab.seq, kind: "lab", lab, test: t });
  }
  for (const m of state.medicines.filter((x) => x.patientId === patientId)) {
    events.push({ date: m.start, seq: m.seq + 0.1, kind: "medStart", medicine: m });
    if (m.stop) events.push({ date: m.stop, seq: m.seq + 0.2, kind: "medStop", medicine: m });
  }
  for (const rx of state.prescriptions.filter((r) => r.patientId === patientId)) {
    events.push({ date: rx.issuedDate, seq: rx.seq, kind: "rx", rx });
  }
  for (const d of (state.dialysisDrafts || []).filter((x) => x.patientId === patientId)) {
    events.push({ date: d.effectiveDate || (d.savedAt ? d.savedAt.slice(0, 10) : ""), seq: d.seq, kind: "dialysisDraft", draft: d });
  }
  for (const v of (state.vitals || []).filter((x) => x.patientId === patientId)) {
    events.push({ date: v.date, seq: v.seq, kind: "vital", vital: v });
  }
  for (const a of state.appointments.filter((x) => x.patientId === patientId && x.status !== "cancelled")) {
    events.push({ date: a.date, seq: a.seq, kind: "visit", appointment: a });
  }
  for (const n of state.chartEntries.filter((x) => x.patientId === patientId)) {
    events.push({ date: n.date, seq: n.seq, kind: "note", note: n });
  }
  for (const i of state.labImages.filter((x) => x.patientId === patientId)) {
    events.push({ date: i.date, seq: i.seq, kind: "labImage", image: i });
  }
  for (const r of state.labRequests.filter((x) => x.patientId === patientId)) {
    events.push({ date: r.date, seq: r.seq, kind: "labRequest", request: r });
  }
  // M-4: seq values come from separate counters (labs, medicines, prescriptions, dialysis drafts,
  // vitals, visits), so comparing them across kinds means nothing. Same-date ties use a fixed
  // kind order, then the newest record of that kind first.
  const kindRank = { visit: 0, note: 1, vital: 2, lab: 3, labImage: 4, labRequest: 5, medStop: 6, medStart: 7, rx: 8, dialysisDraft: 9 };
  return events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.kind !== b.kind) return kindRank[a.kind] - kindRank[b.kind];
    return b.seq - a.seq;
  });
}

// The chart: timeline events grouped into one entry per visit date, newest first.
export function chartDays(state, patientId) {
  const days = [];
  for (const ev of timelineFor(state, patientId)) {
    const last = days[days.length - 1];
    if (last && last.date === ev.date) last.events.push(ev);
    else days.push({ date: ev.date, events: [ev] });
  }
  return days;
}

export const CHART_FILTERS = {
  all: null,
  notes: ["note"],
  visits: ["visit"],
  labs: ["lab", "labImage", "labRequest"],
  medicines: ["medStart", "medStop", "rx"],
  vitals: ["vital"],
  dialysis: ["dialysisDraft"],
};

// Keeps the matching events of each day and drops days with none. textOf(event) is the searched text;
// every typed word must appear in it.
export function filterChartDays(days, { query = "", kind = "all", from = "", to = "" }, textOf) {
  const words = query.toLowerCase().split(/\s+/).filter(Boolean);
  const kinds = CHART_FILTERS[kind];
  return days
    .filter((d) => inRange(d.date, from, to))
    .map((d) => ({
      date: d.date,
      events: d.events.filter((ev) => {
        if (kinds && !kinds.includes(ev.kind)) return false;
        const text = words.length ? textOf(ev).toLowerCase() : "";
        return words.every((w) => text.includes(w));
      }),
    }))
    .filter((d) => d.events.length > 0);
}

// Reminders strip (D-12, C13): visits today and scheduled visits already past.
// No lab-due rule exists in the spec, so lab-due reminders are not produced.
export function remindersFor(state, today) {
  const rows = [];
  for (const a of state.appointments) {
    const p = patientById(state, a.patientId);
    if (!p || p.archived || a.status !== "scheduled") continue;
    if (a.date === today) rows.push({ kind: "visit", text: S.reminders.visit(p.name, fmtDate(a.date)), id: a.id, patientId: p.id });
    else if (a.date < today) rows.push({ kind: "overdue", text: S.reminders.overdue(`${p.name}, ${fmtDate(a.date)}`), id: a.id, patientId: p.id });
  }
  return rows;
}

// ---- Prescription draft -----------------------------------------------------

// Fingerprint over the active medicine list and every printed value (CR-22).
export function fingerprintFor(state, patientId, today) {
  const values = activeMedicines(state, patientId, today).map((m) => [
    m.id,
    m.name,
    m.strength,
    m.dose,
    m.route,
    m.frequency,
    m.directions,
    m.start,
    m.stop,
  ]);
  return hashString(JSON.stringify([patientId, values]));
}

export function buildDraft(state, patientId, today) {
  const meds = activeMedicines(state, patientId, today);
  const directions = {};
  for (const m of meds) directions[m.id] = m.directions;
  return {
    patientId,
    fingerprint: fingerprintFor(state, patientId, today),
    unticked: [],
    directions,
    reviewed: false,
    invalidated: false,
    stoppedNames: [],
  };
}

// Returns the draft lines (every active medicine, with selection and missing fields).
export function draftLines(state, draft, today) {
  return activeMedicines(state, draft.patientId, today).map((m) => {
    const dir = draft.directions[m.id] ?? m.directions ?? "";
    const missing = [];
    if (!String(m.dose ?? "").trim()) missing.push("dose");
    if (!String(m.frequency ?? "").trim()) missing.push("frequency");
    if (!String(dir).trim()) missing.push("directions");
    return {
      medicine: m,
      directions: dir,
      selected: !draft.unticked.includes(m.id),
      missing,
    };
  });
}

// Mutates state.drafts[patientId] inside a commit. Returns "none" | "ok" | "rebuilt".
// Rebuilds on mismatch: discards draft edits, resets selection, clears review tick,
// and records stopped ticked medicines (RX-24, RX-25).
export function reconcileDraft(state, patientId, today, { markInvalidated }) {
  const draft = state.drafts[patientId];
  if (!draft) return "none";
  const current = fingerprintFor(state, patientId, today);
  if (current === draft.fingerprint) return "ok";
  const previouslyTicked = activeAtBuild(draft);
  const nowActive = new Set(activeMedicines(state, patientId, today).map((m) => m.id));
  const stopped = previouslyTicked.filter((id) => !nowActive.has(id));
  const names = stopped
    .map((id) => state.medicines.find((m) => m.id === id))
    .filter(Boolean)
    .map((m) => m.name);
  const rebuilt = buildDraft(state, patientId, today);
  rebuilt.invalidated = markInvalidated;
  rebuilt.stoppedNames = names;
  state.drafts[patientId] = rebuilt;
  return "rebuilt";
}

// Medicine ids that were ticked when the draft was last built (approximation kept on the draft).
function activeAtBuild(draft) {
  return Object.keys(draft.directions).filter((id) => !draft.unticked.includes(id));
}

export function reconcileAllDrafts(state, today) {
  for (const patientId of Object.keys(state.drafts)) {
    reconcileDraft(state, patientId, today, { markInvalidated: true });
  }
}

// Confirm reason, priority per CR-17. Returns null when Confirm may be enabled.
export function confirmBlocker(lines, draft) {
  const selected = lines.filter((l) => l.selected);
  if (selected.length === 0) return { reason: "noneSelected" };
  const blocked = selected.filter((l) => l.missing.some((f) => f === "dose" || f === "frequency" || f === "directions"));
  if (blocked.length > 0) return { reason: "missing", count: blocked.length };
  if (!draft.reviewed || draft.invalidated) return { reason: "hint" };
  return null;
}

// Builds the frozen issued record (RX-10, CR-19). Returns the new id.
export function issueDraft(state, draft, today, header, patientName) {
  const lines = draftLines(state, draft, today)
    .filter((l) => l.selected)
    .map((l) => ({
      medicineId: l.medicine.id,
      name: l.medicine.name,
      strength: l.medicine.strength,
      dose: l.medicine.dose,
      route: l.medicine.route,
      frequency: l.medicine.frequency,
      directions: String(l.directions).trim(),
      start: l.medicine.start,
      stop: l.medicine.stop || "",
    }));
  if (lines.length === 0) throw new Error("no lines");
  state.rxSeq += 1;
  const patient = patientById(state, draft.patientId);
  const id = `RX-${String(state.rxSeq).padStart(4, "0")}`;
  const record = {
    id,
    seq: state.rxSeq,
    patientId: draft.patientId,
    patientName,
    patientBirthDate: patient ? patient.birthDate : "",
    patientSex: patient ? patient.sex : "",
    issuedAt: new Date().toISOString(),
    issuedDate: today,
    status: "ISSUED",
    header: { ...header },
    lines,
  };
  state.prescriptions.push(record);
  delete state.drafts[draft.patientId];
  return id;
}

export function freezeRecord(record) {
  return deepFreeze(record);
}

export function reminderCount(state, today) {
  return remindersFor(state, today).length;
}

export { todayISO, addDays };
