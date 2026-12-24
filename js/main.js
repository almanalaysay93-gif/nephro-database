// Boot: load storage, register routes, wire other-tab sync, fill static chrome text.
// Every visible string comes from strings.js (S); nothing here is hard-coded English.

import { S } from "./strings.js";
import { el, icon } from "./lib.js";
import * as store from "./store.js";
import { route, start, refresh, currentIsForm } from "./router.js";
import { initTheme } from "./theme.js";
import { NephroMotion } from "./motion.js";
import { patientsScreen } from "./screens/patients.js";
import { addPatientScreen } from "./screens/addPatient.js";
import { patientScreen } from "./screens/patient.js";
import { clinicalSummaryFormScreen } from "./screens/clinicalSummary.js";
import { vitalsFormScreen } from "./screens/vitals.js";
import { hdDraftFormScreen, pdDraftFormScreen } from "./screens/dialysis.js";
import { medicineFormScreen } from "./screens/medicine.js";
import { labHistoryScreen, labFormScreen } from "./screens/lab.js";
import { chartFormScreen, visitScreen } from "./screens/chart.js";
import { labRequestFormScreen, labRequestScreen } from "./screens/labRequest.js";
import { draftScreen, issuedScreen } from "./screens/draft.js";
import { appointmentsScreen, appointmentFormScreen } from "./screens/appointments.js";
import { aboutScreen } from "./screens/about.js";
import { dashboardScreen } from "./screens/dashboard.js";

function fillStaticText() {
  document.querySelectorAll("[data-text]").forEach((node) => {
    const key = node.getAttribute("data-text");
    const value = key.split(".").reduce((o, k) => (o ? o[k] : undefined), S);
    if (typeof value === "string") node.textContent = value;
  });
  document.querySelectorAll("[data-label]").forEach((node) => {
    const key = node.getAttribute("data-label");
    const value = key.split(".").reduce((o, k) => (o ? o[k] : undefined), S);
    if (typeof value === "string") node.setAttribute("aria-label", value);
  });
  const meta = document.querySelector('meta[name="description"]');
  if (meta) meta.setAttribute("content", S.meta.description);
}

function buildBottomNav() {
  const nav = document.getElementById("bottom-nav");
  if (!nav) return;
  nav.setAttribute("aria-label", S.app.mainNavLabel);
  const items = [
    ["dashboard", "#/dashboard", S.shell.navDashboard, "grid"],
    ["patients", "#/patients", S.app.navPatients, "person"],
    ["appointments", "#/calendar", S.app.navAppointments, "calendar"],
    ["about", "#/about", S.app.navAbout, "info"],
  ];
  nav.replaceChildren(...items.map(([key, href, label, iconName]) =>
    el("a", { class: "nav-item", href, "data-nav": key }, icon(iconName), el("span", { class: "nav-label", text: label }))));
}

// Desktop rail (>=1024px, css/shell.css). Same nav keys as the bottom nav so setNav marks both.
function buildSidebar() {
  const nav = document.getElementById("sidebar");
  if (!nav) return;
  nav.setAttribute("aria-label", S.app.mainNavLabel);
  const items = [
    ["dashboard", "#/dashboard", S.shell.navDashboard, "grid"],
    ["patients", "#/patients", S.shell.navPatients, "person"],
    ["appointments", "#/calendar", S.shell.navAppointments, "calendar"],
    ["about", "#/about", S.shell.navAbout, "info"],
  ];
  nav.replaceChildren(
    el("div", { class: "sidebar-brand" },
      el("span", { class: "sidebar-name", text: S.app.name }),
      el("span", { class: "sidebar-demo", text: S.app.demoLabel })),
    ...items.map(([key, href, label, iconName]) =>
      el("a", { class: "sidebar-link", href, "data-nav": key }, icon(iconName), el("span", { class: "sidebar-label", text: label }))));
}

function registerRoutes() {
  route("/dashboard", dashboardScreen);
  route("/patients/new", addPatientScreen);
  route("/patients", patientsScreen);
  route("/patient/:id/edit", clinicalSummaryFormScreen);
  route("/patient/:id/vitals/new", vitalsFormScreen);
  route("/patient/:id/dialysis/hd/new", hdDraftFormScreen);
  route("/patient/:id/dialysis/pd/new", pdDraftFormScreen);
  route("/patient/:id/labs/new", labFormScreen);
  route("/patient/:id/lab/:test", labHistoryScreen);
  route("/patient/:id/labrequest/new", labRequestFormScreen);
  route("/labrequest/:rid", labRequestScreen);
  route("/patient/:id/chart/new", chartFormScreen);
  route("/patient/:id/visit/:date", visitScreen);
  route("/patient/:id/medicine/new", medicineFormScreen);
  route("/patient/:id/medicine/:mid/edit", medicineFormScreen);
  route("/patient/:id/rx/new", draftScreen);
  route("/patient/:id", patientScreen);
  route("/rx/:rxId", issuedScreen);
  route("/calendar/new", appointmentFormScreen);
  route("/calendar/edit/:aid", appointmentFormScreen);
  route("/calendar", appointmentsScreen);
  route("/about", aboutScreen);
}

function boot() {
  initTheme();
  fillStaticText();
  buildBottomNav();
  buildSidebar();
  store.load();
  registerRoutes();
  NephroMotion.init();
  // Other tabs: re-read and re-render, except while a form is open (cannot lose typed values).
  store.watchOtherTabs(() => {
    if (!currentIsForm()) refresh();
  });
  start(document.getElementById("main"));
}

boot();
