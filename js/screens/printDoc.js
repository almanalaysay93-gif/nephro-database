// Printable sheet shared by the issued prescription and the laboratory request: on-screen preview
// at the real paper width, a paper-size choice remembered per document type, and the print button.
// css/print.css hides everything except the sheet.

import { S } from "../strings.js";
import { el, ageYears } from "../lib.js";
import { frame } from "../data.js";
import { button, field, pageHead } from "../ui.js";
import { sexLabel } from "./shared.js";

// small: narrow paper, where the medicine table is laid out as blocks and margins shrink.
const PAPERS = {
  a4: { w: "210mm", h: "297mm" },
  letter: { w: "8.5in", h: "11in" },
  folio: { w: "8.5in", h: "13in" },
  a5: { w: "148mm", h: "210mm", small: true },
  half: { w: "5.5in", h: "8.5in", small: true },
};
const paperKey = (docType) => `nephro-db:paper:${docType}`;

function storedPaper(docType) {
  const key = localStorage.getItem(paperKey(docType));
  return Object.hasOwn(PAPERS, key) ? key : "a4";
}

export function ageSex(birthDate, sex, onDate) {
  return birthDate ? S.patients.rowMeta(ageYears(birthDate, onDate), sexLabel(sex)) : "";
}

// meta: [label, value] pairs; empty values are left out.
export function printScreen({ docType, metaTitle, title, back, intro = [], header, banner, footer, meta, body }) {
  const head = header || {};
  const sheet = el("section", { class: "rx-doc sheet", "aria-label": title },
    el("div", { class: "print-header" },
      el("p", { class: "print-banner-line", text: banner }),
      el("p", { class: "doc-clinic", text: head.clinic || "" }),
      el("p", { text: head.doctor || "" }),
      el("p", { text: head.licence || "" }),
      el("p", { text: head.ptr || "" })),
    el("div", { class: "rx-doc-body" },
      el("dl", { class: "rx-doc-meta" }, meta.filter(([, v]) => v).map(([label, value]) =>
        el("div", null, el("dt", { text: label }), el("dd", { text: value })))),
      body,
      el("div", { class: "doc-signature" },
        el("p", { text: head.doctor || "" }),
        el("p", { text: S.rx.fieldSignature }))),
    el("div", { class: "print-footer" }, el("p", { text: footer }), el("p", { text: banner })));

  // @page cannot read custom properties or attributes, so the chosen size is written as a rule.
  const pageRule = el("style", { id: "paper-size" });
  const select = el("select", { class: "input" },
    Object.keys(PAPERS).map((k) => el("option", { value: k, selected: k === storedPaper(docType) }, S.print.sizes[k])));
  function applyPaper() {
    const paper = PAPERS[select.value];
    sheet.style.setProperty("--paper-w", paper.w);
    sheet.style.setProperty("--paper-h", paper.h);
    sheet.toggleAttribute("data-small", Boolean(paper.small));
    const marginY = paper.small ? "8mm" : "10mm";
    sheet.style.setProperty("--page-margin-y", marginY);
    pageRule.textContent = `@page { size: ${paper.w} ${paper.h}; margin: ${marginY} ${paper.small ? "10mm" : "16mm"}; }`;
  }
  select.addEventListener("change", () => {
    applyPaper();
    try {
      localStorage.setItem(paperKey(docType), select.value);
    } catch (err) {
      // storage full: the size still applies to this print
    }
  });
  applyPaper();
  document.getElementById("paper-size")?.remove();
  document.head.append(pageRule);

  const node = frame(
    pageHead(title, { back, backLabel: S.lab.backToPatient }),
    ...intro,
    el("div", { class: "print-controls" },
      field({ id: "paper-select", label: S.print.paper, control: select, hint: S.print.paperHint }).wrap,
      button(S.print.button, () => window.print(), "primary")),
    el("h2", { class: "section-title", text: S.print.preview }),
    sheet,
    el("div", { class: "print-watermark", "aria-hidden": "true" },
      el("span", null, banner), el("span", null, banner), el("span", null, banner)),
  );
  node.classList.add("print-view");
  return { title: metaTitle, node, nav: "patients", teardown: () => pageRule.remove() };
}
