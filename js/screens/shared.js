// Pieces shared by several screens: reminders strip (C13) and sex labels.

import { S } from "../strings.js";
import { el, icon, todayISO } from "../lib.js";
import { remindersFor } from "../domain.js";
import * as store from "../store.js";

export function sexLabel(key) {
  if (key === "female") return S.addPatient.sexFemale;
  if (key === "male") return S.addPatient.sexMale;
  return S.addPatient.sexNotRecorded;
}

// Reminders strip (opaque card, D-12). Up to three rows, then "View all" (CR-11).
export function remindersStrip() {
  const rows = remindersFor(store.get(), todayISO());
  const count = rows.length;
  const head = el("div", { class: "reminders-head" },
    el("h2", { id: "reminders-title", class: "section-title", text: S.reminders.title }),
    count ? el("p", { class: "reminders-count", text: S.reminders.count(count) }) : null);
  const body = count === 0
    ? el("p", { class: "reminders-none", text: S.reminders.none })
    : el("ul", { class: "reminders-list" }, rows.slice(0, 3).map((row) =>
      el("li", { class: `reminder reminder-${row.kind}` },
        icon(row.kind === "overdue" ? "warning" : "schedule"),
        el("a", { class: "reminder-link", href: `#/patient/${row.patientId}` }, row.text))));
  const more = count > 3
    ? el("a", { class: "reminders-more", href: "#/calendar" }, S.reminders.viewAll(count))
    : null;
  return el("section", { class: "reminders", "aria-labelledby": "reminders-title" },
    head,
    body,
    count ? null : null,
    el("p", { class: "reminders-note", text: S.reminders.note }),
    more);
}
