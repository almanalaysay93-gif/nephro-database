// Domain rules: lab tests, flags, active medicines, timeline, reminders,
// prescription draft (fingerprint, invalidation, selection) and issuing.
// Rules: ROUND2_CONTRACT sections 2 and 3, UX_STATES section 5 (RX-01..RX-27).

import { S } from "./strings.js";
import { addDays, deepFreeze, fmtDate, hashString, todayISO } from "./lib.js";

// Demo reference ranges. These are fictional display values (A-6), not clinical guidance.
export const LAB_TESTS = [
  { key: "creatinine", name: S.lab.testCreatinine, unit: "µmol/L", low: 53, high: 115 },
  { key: "egfr", name: S.lab.testEgfr, unit: "mL/min/1.73m²", low: 60, high: 120 },
  { key: "potassium", name: S.lab.testPotassium, unit: "mmol/L", low: 3.5, high: 5.0 },
  { key: "haemoglobin", name: S.lab.testHaemoglobin, unit: "g/L", low: 120, high: 160 },
  { key: "phosphate", name: S.lab.testPhosphate, unit: "mmol/L", low: 0.8, high: 1.5 },
  { key: "calcium", name: S.lab.testCalcium, unit: "mmol/L", low: 2.2, high: 2.6 },
  { key: "pth", name: S.lab.testPth, unit: "pmol/L", low: 1.6, high: 6.9 },
  { key: "albumin", name: S.lab.testAlbumin, unit: "g/L", low: 35, high: 50 },
];

export function labTest(key) {
  return LAB_TESTS.find((t) => t.key === key) || null;
}

export function flagFor(value, test) {
  if (value < test.low) return "below";
  if (value > test.high) return "above";
  return "within";
}

export function flagText(flag) {
  if (flag === "above") return S.patient.flagAbove;
  if (flag === "below") return S.patient.flagBelow;
  return S.patient.flagWithin;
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
  for (const a of state.appointments.filter((x) => x.patientId === patientId && x.status !== "cancelled")) {
    events.push({ date: a.date, seq: a.seq, kind: "visit", appointment: a });
  }
  // M-4: seq values come from separate counters (labs, medicines, prescriptions, visits), so
  // comparing them across kinds means nothing. Same-date ties use a fixed kind order, then the
  // newest record of that kind first.
  const kindRank = { medStop: 0, medStart: 1, rx: 2, lab: 3, visit: 4 };
  return events.sort((a, b) => {
    if (a.date !== b.date) return a.date < b.date ? 1 : -1;
    if (a.kind !== b.kind) return kindRank[a.kind] - kindRank[b.kind];
    return b.seq - a.seq;
  });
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
  const id = `RX-${String(state.rxSeq).padStart(4, "0")}`;
  const record = {
    id,
    seq: state.rxSeq,
    patientId: draft.patientId,
    patientName,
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
