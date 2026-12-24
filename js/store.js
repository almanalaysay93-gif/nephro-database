// Versioned localStorage store. Key nephro-db:v1.
// Missing key -> three fictional demo patients, no notice. Invalid JSON or wrong shape/version ->
// empty store in memory, notice shown, raw value kept under nephro-db:v1:unreadable.
// The main key is not overwritten on load; the next successful save replaces it.

import { clone } from "./lib.js";

export const KEY = "nephro-db:v1";
export const UNREADABLE_KEY = "nephro-db:v1:unreadable";
const VERSION = 1;

export class StorageFullError extends Error {}

export function emptyState() {
  return {
    version: VERSION,
    patientSeq: 0,
    labSeq: 0,
    medicineSeq: 0,
    apptSeq: 0,
    rxSeq: 0,
    dialysisSeq: 0,
    vitalSeq: 0,
    chartSeq: 0,
    labImageSeq: 0,
    labRequestSeq: 0,
    patients: [],
    labs: [],
    medicines: [],
    appointments: [],
    prescriptions: [],
    dialysisDrafts: [],
    vitals: [],
    chartEntries: [],
    labImages: [],
    labRequests: [],
    drafts: {},
  };
}

function demoState() {
  const patients = [
    { name: "Demo Patient A", birthDate: "1967-04-12", sex: "female" },
    { name: "Demo Patient B", birthDate: "1983-09-21", sex: "male" },
    { name: "Demo Patient C", birthDate: "1975-02-06", sex: "notRecorded" },
  ].map((person, i) => ({
    id: `NDB-${String(i + 1).padStart(4, "0")}`, seq: i + 1, archived: false,
    phone: "", diagnosis: "", allergies: "", modality: "", modalityNote: "", ...person,
  }));
  return { ...emptyState(), patients, patientSeq: patients.length };
}

export function serialize(state) {
  return JSON.stringify(state);
}

function validate(obj) {
  if (!obj || typeof obj !== "object" || obj.version !== VERSION) return false;
  const arrays = ["patients", "labs", "medicines", "appointments", "prescriptions"];
  if (!arrays.every((k) => Array.isArray(obj[k]))) return false;
  if (!obj.drafts || typeof obj.drafts !== "object" || Array.isArray(obj.drafts)) return false;
  const seqs = ["patientSeq", "labSeq", "medicineSeq", "apptSeq", "rxSeq"];
  if (!seqs.every((k) => Number.isInteger(obj[k]) && obj[k] >= 0)) return false;
  // Backward-compatible optional collections: data saved before they existed still loads.
  // emptyState() supplies the missing ones in normalizeState().
  const laterArrays = ["dialysisDrafts", "vitals", "chartEntries", "labImages", "labRequests"];
  if (!laterArrays.every((k) => obj[k] === undefined || Array.isArray(obj[k]))) return false;
  const laterSeqs = ["dialysisSeq", "vitalSeq", "chartSeq", "labImageSeq", "labRequestSeq"];
  if (!laterSeqs.every((k) => obj[k] === undefined || (Number.isInteger(obj[k]) && obj[k] >= 0))) return false;
  // A stored issued record with zero lines is treated as corrupt (UX_STATES C9).
  if (obj.prescriptions.some((rx) => !rx || !Array.isArray(rx.lines) || rx.lines.length === 0)) return false;
  return true;
}

function normalizeState(obj) {
  return {
    ...emptyState(),
    ...obj,
    patients: obj.patients.map((p) => ({
      allergies: "",
      modality: "",
      modalityNote: "",
      ...p,
    })),
  };
}

let state = emptyState();
let notice = false;
const listeners = new Set();

function notify() {
  for (const fn of listeners) fn(state);
}

function readRaw() {
  return { raw: localStorage.getItem(KEY) };
}

// Parses the stored value. Returns { state, notice }.
function parseStored(raw) {
  if (raw === null) return { state: demoState(), notice: false };
  try {
    const obj = JSON.parse(raw);
    if (validate(obj)) return { state: normalizeState(obj), notice: false };
  } catch (err) {
    // fall through to the unreadable path
  }
  if (localStorage.getItem(UNREADABLE_KEY) === null) {
    try {
      localStorage.setItem(UNREADABLE_KEY, raw);
    } catch (err) {
      // storage full: the notice still shows; the raw value stays in the main key
    }
  }
  return { state: emptyState(), notice: true };
}

export function load() {
  const { raw } = readRaw();
  const result = parseStored(raw);
  state = result.state;
  notice = result.notice;
  return state;
}

// Re-reads from storage (used by the issued view, UX_STATES C9 / CR-19).
export function reread() {
  const result = parseStored(readRaw().raw);
  if (result.notice) {
    notice = true;
  }
  state = result.state;
  return state;
}

export function get() {
  return state;
}

export function hasNotice() {
  return notice;
}

export function clearNotice() {
  notice = false;
}

// Runs mutator on a copy, saves, then swaps in the new state.
// Throws StorageFullError when the browser refuses the write; state is unchanged then.
export function commit(mutator) {
  const next = clone(state);
  const result = mutator(next);
  const text = serialize(next);
  try {
    localStorage.setItem(KEY, text);
  } catch (err) {
    throw new StorageFullError(err && err.message);
  }
  state = next;
  notice = false;
  notify();
  return result;
}

// Reset (D-15): everything the app stores is cleared, including the unreadable backup key.
export function resetAll() {
  const next = emptyState();
  const text = serialize(next);
  try {
    localStorage.setItem(KEY, text);
    localStorage.removeItem(UNREADABLE_KEY);
  } catch (err) {
    throw new StorageFullError(err && err.message);
  }
  state = next;
  notice = false;
  notify();
}

export function subscribe(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Other tabs: reload when the stored value changes.
export function watchOtherTabs(onChange) {
  window.addEventListener("storage", (event) => {
    if (event.key !== KEY && event.key !== null) return;
    reread();
    onChange(state);
  });
}
