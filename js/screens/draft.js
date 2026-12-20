// Prescription draft (C-rx draft, #/patient/:id/rx/new) and issued view (#/rx/:rxId).
// Rules: ROUND2_CONTRACT sections 2 and 3; UX_STATES RX-01..RX-27.
// Only active medicines are listed and ticked by default. Directions are the only
// editable field and are draft-only (D-10). Confirm is aria-disabled, never disabled (CR-17).

import { S } from "../strings.js";
import { el, todayISO, fmtDate } from "../lib.js";
import { StorageFullError } from "../store.js";
import * as store from "../store.js";
import { frame, mutate, saveFailedNotice } from "../data.js";
import { badge, field, notice, pageHead, linkButton, openDialog, toast, emptyState } from "../ui.js";
import {
  activeMedicines, buildDraft, confirmBlocker, draftLines, fingerprintFor, freezeRecord, issueDraft, patientById, reconcileDraft,
} from "../domain.js";
import { go, refresh, currentPathIs } from "../router.js";

const FIELD_KEYS = { dose: S.rx.colDose, frequency: S.rx.colFrequency, directions: S.rx.colDirections };

function header() {
  return { clinic: S.rx.headerClinic, doctor: S.rx.headerDoctor, licence: S.rx.headerLicence, ptr: S.rx.headerPtr };
}

function blockerText(b, count) {
  if (!b) return "";
  if (b.reason === "noneSelected") return S.rx.noneSelected;
  if (b.reason === "missing") return S.rx.missingFieldsError(b.count ?? count);
  return S.rx.confirmHint;
}

export function draftScreen({ id }) {
  const today = todayISO();
  const state0 = store.get();
  const patient0 = patientById(state0, id);
  const draftPath = `/patient/${id}/rx/new`;

  if (!patient0) {
    return { title: S.meta.titles.rxDraft, node: frame(pageHead(S.patient.notFound, { back: "#/patients", backLabel: S.common.back })), nav: "patients" };
  }
  if (patient0.archived) {
    return {
      title: S.meta.titles.rxDraft,
      node: frame(pageHead(S.rx.draftTitle, { back: `#/patient/${id}`, backLabel: S.patient.backLink }),
        notice(S.patient.archivedBanner, { kind: "info" })),
      nav: "patients",
    };
  }

  // This page was showing this patient's draft, and the draft has gone (issued in another
  // tab). Do not rebuild it silently: a fresh draft could be confirmed as a second copy (RX-26).
  const wasShowingDraft = [...document.querySelectorAll("[data-draft-patient]")].some((n) => n.dataset.draftPatient === id);
  let consumed = false;
  // Open or reconcile the draft (RX-01, CR-22). Creates it on first open.
  try {
    mutate((next) => {
      if (!next.drafts[id]) {
        if (wasShowingDraft) { consumed = true; return; }
        next.drafts[id] = buildDraft(next, id, today);
      } else reconcileDraft(next, id, today, { markInvalidated: true });
    });
  } catch (err) {
    if (!(err instanceof StorageFullError)) console.error(err);
    return { title: S.meta.titles.rxDraft, node: frame(pageHead(S.rx.draftTitle, { back: `#/patient/${id}`, backLabel: S.patient.backLink }), saveFailedNotice()), nav: "patients" };
  }

  if (consumed) {
    return {
      title: S.meta.titles.rxDraft,
      node: frame(pageHead(S.rx.draftTitle, { back: `#/patient/${id}`, backLabel: S.patient.backLink }),
        notice(S.rx.draftGone, { kind: "warn", focusable: true })),
      nav: "patients",
    };
  }

  const state = store.get();
  const draft = state.drafts[id];
  const p = patientById(state, id);
  const meds = activeMedicines(state, id, today);
  const lineList = draftLines(state, draft, today);
  const blocker = confirmBlocker(lineList, draft);

  const rowRefs = new Map();
  const summaryBox = el("div", { class: "summary-box" });

  // Banner after a rebuild (RX-24, RX-25). Focus moves to it.
  let banner = null;
  if (draft.invalidated) {
    const children = [S.rx.draftInvalidated];
    banner = notice(children[0], { kind: "warn", focusable: true, id: "rx-invalidated" });
    for (const name of draft.stoppedNames || []) {
      banner.append(el("p", { class: "notice-extra", text: S.rx.stoppedSinceDraft(name) }));
    }
  }

  const confirmBtn = el("button", { type: "button", class: "btn btn-primary", id: "rx-confirm", "aria-disabled": "true" }, S.rx.confirm);
  const blockerNote = el("p", { class: "rx-blocker", id: "rx-blocker" });

  const footer = el("div", { class: "rx-footer" }, blockerNote, confirmBtn);

  function firstErrorTarget() {
    for (const ref of rowRefs.values()) {
      if (ref.missing.length) return ref.dir;
    }
    if (!draft.reviewed && reviewBox) return reviewBox;
    const sel = rowRefs.values().next().value;
    return sel ? sel.cb : null;
  }

  function currentDraft() {
    return store.get().drafts[id] || null;
  }

  function updateFooter() {
    const d = currentDraft();
    if (!d) return;
    const cur = draftLines(store.get(), d, todayISO());
    const b = confirmBlocker(cur, d);
    if (b) {
      confirmBtn.setAttribute("aria-disabled", "true");
      confirmBtn.setAttribute("aria-describedby", "rx-blocker");
      blockerNote.textContent = blockerText(b, b.count);
      blockerNote.hidden = false;
    } else {
      confirmBtn.removeAttribute("aria-disabled");
      confirmBtn.removeAttribute("aria-describedby");
      blockerNote.textContent = "";
      blockerNote.hidden = true;
    }
    confirmBtn.dataset.blocked = b ? "true" : "false";
  }

  function rowWarn(mid, missing) {
    const ref = rowRefs.get(mid);
    if (!ref) return;
    ref.missing = missing.filter((f) => f === "dose" || f === "frequency" || f === "directions");
    if (ref.missing.length) {
      ref.warn.textContent = "";
      ref.warn.append(el("span", { text: S.rx.missingFields(ref.missing.map((f) => FIELD_KEYS[f])) }));
      ref.warn.hidden = false;
    } else {
      ref.warn.textContent = "";
      ref.warn.hidden = true;
    }
  }

  function line(entry) {
    const m = entry.medicine;
    const cb = el("input", { type: "checkbox", id: `rx-sel-${m.id}`, checked: entry.selected });
    const dirTextarea = el("textarea", { class: "input textarea", rows: "3", id: `dir-${m.id}` }, entry.directions || "");
    const dirField = field({ id: `dir-${m.id}`, label: S.rx.colDirections, control: dirTextarea, hint: S.rx.directionsNote });
    const warn = el("p", { class: "field-warn", role: "status", hidden: true, id: `warn-${m.id}` });
    const cell = (v) => el("dd", { text: v || S.rx.fieldNotEntered });

    cb.addEventListener("change", () => {
      mutate((next) => {
        const d = next.drafts[id];
        if (!d) return;
        const set = new Set(d.unticked);
        if (cb.checked) set.delete(m.id);
        else set.add(m.id);
        d.unticked = [...set];
      });
      refreshLine(m.id);
    });
    dirTextarea.addEventListener("change", () => {
      mutate((next) => {
        const d = next.drafts[id];
        if (!d) return;
        d.directions[m.id] = dirTextarea.value;
        // D-19(a): a draft-only edit after the review tick clears the tick, so the
        // reviewer must confirm the changed text again.
        if (d.reviewed) d.reviewed = false;
      });
      if (reviewBox.checked) reviewBox.checked = false;
      refreshLine(m.id);
    });

    const node = el("li", { class: "rx-line" },
      el("div", { class: "rx-line-head" },
        el("label", { class: "check-label", for: `rx-sel-${m.id}` }, cb, el("span", { text: S.rx.include(m.name) }))),
      el("dl", { class: "rx-fields" },
        el("div", null, el("dt", { text: S.rx.colName }), el("dd", { text: m.name })),
        el("div", null, el("dt", { text: S.rx.colStrength }), cell(m.strength)),
        el("div", null, el("dt", { text: S.rx.colDose }), cell(m.dose)),
        el("div", null, el("dt", { text: S.rx.colRoute }), cell(m.route)),
        el("div", null, el("dt", { text: S.rx.colFrequency }), cell(m.frequency))),
      dirField.wrap,
      warn);
    rowRefs.set(m.id, { cb, dir: dirTextarea, warn, li: node, missing: [] });
    return node;
  }

  function refreshLine(mid) {
    const d = currentDraft();
    if (!d) return;
    const entry = draftLines(store.get(), d, todayISO()).find((l) => l.medicine.id === mid);
    if (entry) rowWarn(mid, entry.missing);
    updateFooter();
  }

  // Review tick (RX-19). Ticking clears the invalidated banner (RX-26).
  const reviewBox = el("input", { type: "checkbox", id: "rx-review", checked: draft.reviewed });
  reviewBox.addEventListener("change", () => {
    mutate((next) => {
      const d = next.drafts[id];
      if (!d) return;
      d.reviewed = reviewBox.checked;
      if (reviewBox.checked) d.invalidated = false;
    });
    if (banner) banner.hidden = true;
    updateFooter();
  });

  confirmBtn.addEventListener("click", () => {
    const d = currentDraft();
    if (!d) return;
    if (confirmBtn.getAttribute("aria-disabled") === "true") {
      const target = firstErrorTarget();
      if (target) target.focus();
      return;
    }
    openDialog({
      title: S.rx.confirmTitle,
      body: el("p", { text: S.rx.confirmBody }),
      actions: [
        { label: S.rx.confirmNo, variant: "secondary", safe: true },
        { label: S.rx.confirmYes, variant: "primary", onClick: () => issue(id, p.name) },
      ],
    });
  });

  let issuedId = null;
  let stale = false;
  function issue(patientId, patientName) {
    stale = false;
    issuedId = null;
    try {
      mutate((next) => {
        const d2 = next.drafts[patientId];
        if (!d2) { stale = true; return; }
        const now = todayISO();
        if (fingerprintFor(next, patientId, now) !== d2.fingerprint) { stale = true; return; }
        if (confirmBlocker(draftLines(next, d2, now), d2)) { stale = true; return; }
        issuedId = issueDraft(next, d2, now, header(), patientName);
      });
    } catch (err) {
      if (!(err instanceof StorageFullError)) console.error(err);
      summaryBox.replaceChildren(saveFailedNotice());
      return;
    }
    if (stale) {
      summaryBox.replaceChildren(notice(S.rx.staleAtConfirm, { kind: "warn", focusable: true }));
      const n = summaryBox.firstChild;
      if (n) n.focus();
      return;
    }
    toast(S.rx.confirmed);
    go(`/rx/${issuedId}`);
  }

  // Build the page
  const listNodes = lineList.length
    ? el("ul", { class: "rx-lines" }, lineList.map((entry) => line(entry)))
    : emptyState(S.rx.noMedicines, null, linkButton(`#/patient/${id}/medicine/new`, S.rx.addMedicine, "secondary"));

  const node = frame(
    pageHead(S.rx.draftTitle, { back: `#/patient/${id}`, backLabel: S.patient.backLink }),
    el("p", { class: "rx-badge" }, badge(S.rx.draftBadge, "draft", "edit")),
    el("p", { class: "muted", text: S.rx.draftNote }),
    banner,
    summaryBox,
    el("section", { class: "section", "aria-labelledby": "rx-meds-title" },
      el("h2", { id: "rx-meds-title", class: "section-title", text: S.rx.medicinesHeading }),
      el("p", { class: "muted", text: S.rx.medicinesNote }),
      listNodes),
    lineList.length || meds.length
      ? el("div", { class: "rx-review" },
        el("label", { class: "check-label", for: "rx-review" }, reviewBox, el("span", { text: S.rx.reviewLabel })))
      : null,
    footer,
  );

  // Marks this page as showing the patient's draft (read by the guard above on refresh).
  node.dataset.draftPatient = id;
  // Initial state: line warnings and footer.
  for (const entry of lineList) rowWarn(entry.medicine.id, entry.missing);
  updateFooter();
  // Banner focus after a rebuild (UX_STATES RX-24). Runs after the router attaches the node.
  if (banner) queueMicrotask(() => banner.focus());

  const teardown = () => {
    // Leaving the draft clears the invalidation banner (RX-26). Refreshing does not.
    if (!currentPathIs(draftPath)) {
      const d = store.get().drafts[id];
      if (d && d.invalidated) {
        try {
          mutate((next) => {
            if (next.drafts[id]) next.drafts[id].invalidated = false;
          });
        } catch (err) {
          if (!(err instanceof StorageFullError)) console.error(err);
        }
      }
    }
  };
  return { title: S.meta.titles.rxDraft, node, nav: "patients", teardown };
}

// ---- Issued view (read-only, frozen copy) -----------------------------------

export function issuedScreen({ rxId }) {
  // CR-19: read the issued record from storage, then freeze it so no code path can change it.
  const found = store.reread().prescriptions.find((r) => r.id === rxId) || null;
  const rx = found ? freezeRecord(found) : null;
  if (!rx) {
    return {
      title: S.meta.titles.rxIssued,
      node: frame(pageHead(S.rx.notFound, { back: "#/patients", backLabel: S.common.back })),
      nav: "patients",
    };
  }
  const head = rx.header || {};
  const thead = el("thead", null, el("tr", null,
    el("th", { scope: "col", text: S.rx.colName }),
    el("th", { scope: "col", text: S.rx.colStrength }),
    el("th", { scope: "col", text: S.rx.colDose }),
    el("th", { scope: "col", text: S.rx.colRoute }),
    el("th", { scope: "col", text: S.rx.colFrequency }),
    el("th", { scope: "col", text: S.rx.colDirections })));
  // data-label feeds the stacked (phone) layout in app.css, where each cell names its field.
  const cell = (v, label) => el("td", { "data-label": label, text: v || S.rx.fieldNotEntered });
  const rows = rx.lines.map((l) => el("tr", null,
    el("td", { "data-label": S.rx.colName, text: l.name }),
    cell(l.strength, S.rx.colStrength), cell(l.dose, S.rx.colDose), cell(l.route, S.rx.colRoute),
    cell(l.frequency, S.rx.colFrequency), cell(l.directions, S.rx.colDirections)));

  const node = frame(
    el("div", { class: "rx-print-banner" }, S.rx.printBanner),
    pageHead(S.rx.number(rx.id)),
    badge(S.rx.issuedBadge, "ok", "lock"),
    el("p", { class: "muted", text: S.rx.issuedNote }),
    el("section", { class: "rx-doc", "aria-label": S.rx.number(rx.id) },
      el("div", { class: "print-header" },
        el("p", { class: "print-banner-line", text: S.rx.printBanner }),
        el("p", { class: "doc-clinic", text: head.clinic || "" }),
        el("p", { text: head.doctor || "" }),
        el("p", { text: head.licence || "" }),
        el("p", { text: head.ptr || "" })),
      el("div", { class: "rx-doc-body" },
      el("dl", { class: "rx-doc-meta" },
        el("div", null, el("dt", { text: S.rx.fieldPatient }), el("dd", { text: rx.patientName })),
        el("div", null, el("dt", { text: S.rx.fieldDate }), el("dd", null, el("time", { datetime: rx.issuedDate, text: fmtDate(rx.issuedDate) }))),
        el("div", null, el("dt", { text: S.rx.fieldStatus }), el("dd", { text: S.rx.issuedBadge }))),
      el("h2", { class: "section-title", text: S.rx.printMedicines }),
      el("div", { class: "table-scroll" },
        el("table", { class: "data-table rx-table" }, thead, el("tbody", null, rows))),
      el("p", { class: "doc-signature", text: S.rx.fieldSignature }),
      el("div", { class: "print-footer" },
        el("p", { text: `${S.rx.number(rx.id)} · ${rx.patientName}` }),
        el("p", { text: S.rx.printBanner })))),
    el("div", { class: "print-watermark", "aria-hidden": "true" },
      el("span", null, S.rx.printBanner), el("span", null, S.rx.printBanner), el("span", null, S.rx.printBanner)),
    el("div", { class: "action-bar" },
      el("button", { type: "button", class: "btn btn-primary", onclick: () => window.print() }, S.rx.printButton)),
    el("p", { class: "muted rx-print-hint", text: S.rx.printHint }),
  );
  return { title: S.meta.titles.rxIssued, node, nav: "patients" };
}
