// Write helpers used by screens. Every write goes through mutate(), which also
// reconciles open prescription drafts (CR-22) in the same atomic save.

import * as store from "./store.js";
import { reconcileAllDrafts } from "./domain.js";
import { el, todayISO } from "./lib.js";
import { notice } from "./ui.js";
import { S } from "./strings.js";

export function mutate(fn) {
  return store.commit((next) => {
    const out = fn(next);
    reconcileAllDrafts(next, todayISO());
    return out;
  });
}

export function nextPatientId(seq) {
  return `NDB-${String(seq).padStart(4, "0")}`;
}

// Shown when a save fails. Typed values stay on screen (START-06).
export function saveFailedNotice() {
  return notice(S.common.genericError, { kind: "warn", focusable: false });
}

// Wraps a screen body and prepends the corrupt-data notice when needed (START-05).
export function frame(...children) {
  const nodes = [];
  if (store.hasNotice()) nodes.push(notice(S.about.corruptNotice, { kind: "warn" }));
  return el("div", { class: "screen" }, ...nodes, ...children);
}
