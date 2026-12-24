// Pieces shared by several screens: reminders strip (C13), sex and dialysis labels, demo header, lab pictures.

import { S } from "../strings.js";
import { el, fmtDate, icon, todayISO } from "../lib.js";
import { readPicture } from "../images.js";
import { notice } from "../ui.js";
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

// Demo clinic and doctor details printed on every document.
export function demoHeader() {
  return { clinic: S.rx.headerClinic, doctor: S.rx.headerDoctor, licence: S.rx.headerLicence, ptr: S.rx.headerPtr };
}

export function dialysisModalityLabel(d) {
  if (d.modality === "hd") return S.dialysis.modalityHd;
  if (d.pdSubtype === "capd") return S.dialysis.modalityCapd;
  if (d.pdSubtype === "apd") return S.dialysis.modalityApd;
  return d.modality.toUpperCase();
}

// Picture thumbnail that opens the full file in a new tab. The blob URL is released on route change.
export function labPicture(image) {
  const box = el("div", { class: "lab-picture" }, el("p", { class: "muted", text: S.lab.pictureLoading }));
  readPicture(image.blobKey).then((blob) => {
    if (!blob) throw new Error(`picture ${image.id} not found`);
    const url = URL.createObjectURL(blob);
    window.addEventListener("hashchange", () => URL.revokeObjectURL(url), { once: true });
    box.replaceChildren(el("a", { class: "lab-picture-link", href: url, target: "_blank", rel: "noopener", "aria-label": S.lab.pictureOpen(image.id) },
      el("img", { src: url, alt: S.lab.pictureAlt(image.id, fmtDate(image.date)) })));
  }).catch((err) => {
    console.error(err);
    box.replaceChildren(notice(S.lab.pictureMissing, { kind: "warn" }));
  });
  return box;
}
