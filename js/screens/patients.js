// Patients list (C1, C2). Route #/patients.

import { S } from "../strings.js";
import { el, ageYears, fmtDate, todayISO } from "../lib.js";
import { latestLabs, nextAppointment } from "../domain.js";
import * as store from "../store.js";
import { queryParams } from "../router.js";
import { frame } from "../data.js";
import { pageHead, emptyState, field, linkButton } from "../ui.js";
import { remindersStrip, sexLabel } from "./shared.js";

// Session-only list state: tab and search text survive moves within the list.
const listUi = { tab: "active", query: "" };

function patientRow(state, p, today) {
  const age = ageYears(p.birthDate, today);
  const next = nextAppointment(state, p.id, today);
  const egfr = latestLabs(state, p.id).find((x) => x.test.key === "egfr");
  return el("li", { class: "patient-item" },
    el("a", { class: "patient-row", href: `#/patient/${p.id}` },
      el("span", { class: "row-name", text: p.name }),
      el("span", { class: "row-meta" },
        el("span", { text: p.id }),
        el("span", { text: S.patients.rowMeta(age, sexLabel(p.sex)) })),
      el("span", { class: "row-visit", text: next ? S.patients.nextVisit(fmtDate(next.date)) : S.patients.noNextVisit }),
      el("span", { class: "row-egfr", text: egfr ? S.patients.eGFRLatest(egfr.lab.value, egfr.lab.unit || egfr.test.unit) : S.patients.noEGFR })));
}

function addButton() {
  return el("div", { class: "primary-block" },
    linkButton("#/patients/new", S.patients.addPatient, "primary", { class: "btn-block" }));
}

// Builds the results for the current tab and search text.
function resultsNodes() {
  const state = store.get();
  const today = todayISO();
  const query = listUi.query.trim().toLowerCase();
  const archived = listUi.tab === "archived";
  const inTab = state.patients.filter((p) => Boolean(p.archived) === archived);
  const matches = inTab.filter((p) => !query || p.name.toLowerCase().includes(query) || p.id.toLowerCase().includes(query));

  if (matches.length === 0) {
    if (query) return [emptyState(S.patients.emptySearchTitle(listUi.query.trim()), S.patients.emptySearchBody)];
    if (archived) return [emptyState(S.patients.emptyArchivedTitle, S.patients.emptyArchivedBody)];
    return [emptyState(S.patients.emptyActiveTitle, S.patients.emptyActiveBody), addButton()];
  }
  const nodes = [
    el("p", { class: "count-label", text: S.patients.countLabel(matches.length) }),
    el("ul", { class: "patient-list" }, matches.map((p) => patientRow(state, p, today))),
  ];
  if (!archived) nodes.push(addButton());
  return nodes;
}

export function patientsScreen() {
  const q = queryParams().q;
  if (q !== undefined) {
    listUi.query = q;
    listUi.tab = "active";
  }
  const results = el("div", { class: "patients-results", id: "patients-results", "aria-live": "polite" });
  const refresh = () => results.replaceChildren(...resultsNodes());

  const searchInput = el("input", {
    type: "search",
    class: "input",
    autocomplete: "off",
    spellcheck: "false",
    placeholder: S.patients.searchPlaceholder,
    value: listUi.query,
  });
  searchInput.addEventListener("input", () => {
    listUi.query = searchInput.value;
    refresh();
  });

  const tabBtns = [];
  const tabs = el("div", { class: "segmented", role: "group", "aria-label": S.patients.title });
  for (const [key, label] of [["active", S.patients.tabActive], ["archived", S.patients.tabArchived]]) {
    const btn = el("button", { type: "button", class: "segment", "aria-pressed": listUi.tab === key ? "true" : "false" }, label);
    btn.addEventListener("click", () => {
      listUi.tab = key;
      tabBtns.forEach((b) => b.setAttribute("aria-pressed", b === btn ? "true" : "false"));
      refresh();
    });
    tabBtns.push(btn);
  }
  tabs.append(...tabBtns);

  refresh();

  const node = frame(
    pageHead(S.patients.title),
    remindersStrip(),
    el("div", { class: "list-controls" },
      field({ id: "patient-search", label: S.patients.searchLabel, control: searchInput }).wrap,
      tabs),
    results,
  );
  return { title: S.meta.titles.patients, node, nav: "patients" };
}
