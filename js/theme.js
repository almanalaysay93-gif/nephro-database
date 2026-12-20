// Remembered Light/Dark theme persistence and toggle control.
// Uses localStorage key "nephro-db:theme" ("light" | "dark"); falls back to OS prefers-color-scheme when unset.

import { el, icon } from "./lib.js";
import { S } from "./strings.js";

export const THEME_KEY = "nephro-db:theme";

const DARK_QUERY = "(prefers-color-scheme: dark)";
let mountedBtn = null;
let listenersBound = false;

function readStoredTheme() {
  try {
    const val = localStorage.getItem(THEME_KEY);
    return val === "light" || val === "dark" ? val : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(mode) {
  try {
    if (mode === "light" || mode === "dark") localStorage.setItem(THEME_KEY, mode);
    else localStorage.removeItem(THEME_KEY);
  } catch {
    // Ignore storage errors (e.g. private mode / quota); document.documentElement.dataset.theme still updates.
  }
}

function systemTheme() {
  return typeof window.matchMedia === "function" && window.matchMedia(DARK_QUERY).matches ? "dark" : "light";
}

export function effectiveTheme() {
  const attr = document.documentElement.dataset.theme;
  if (attr === "light" || attr === "dark") return attr;
  return readStoredTheme() || systemTheme();
}

function applyDomTheme(mode) {
  if (mode === "light" || mode === "dark") document.documentElement.dataset.theme = mode;
  else delete document.documentElement.dataset.theme;
}

function syncButton() {
  if (!mountedBtn || !mountedBtn.isConnected) return;
  const dark = effectiveTheme() === "dark";
  mountedBtn.setAttribute("aria-pressed", dark ? "true" : "false");
  mountedBtn.setAttribute("aria-label", dark ? S.shell.themeToLightAria : S.shell.themeToDarkAria);
  mountedBtn.replaceChildren(
    icon(dark ? "moon" : "sun"),
    el("span", { class: "theme-toggle-label", text: dark ? S.shell.themeDark : S.shell.themeLight }),
  );
}

function bindGlobalListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener("storage", (event) => {
    if (event.key !== THEME_KEY && event.key !== null) return;
    applyDomTheme(readStoredTheme());
    syncButton();
  });
  if (typeof window.matchMedia === "function") {
    const mq = window.matchMedia(DARK_QUERY);
    const onSystemChange = () => {
      if (!readStoredTheme()) syncButton();
    };
    if (typeof mq.addEventListener === "function") mq.addEventListener("change", onSystemChange);
    else if (typeof mq.addListener === "function") mq.addListener(onSystemChange);
  }
}

export function initTheme() {
  applyDomTheme(readStoredTheme());
  bindGlobalListeners();
  syncButton();
  return effectiveTheme();
}

export function setTheme(mode) {
  const next = mode === "light" || mode === "dark" ? mode : null;
  writeStoredTheme(next);
  applyDomTheme(next);
  syncButton();
  return effectiveTheme();
}

export function toggleTheme() {
  return setTheme(effectiveTheme() === "dark" ? "light" : "dark");
}

export function mountThemeToggle(container) {
  if (!container) return null;
  bindGlobalListeners();
  const existing = container.querySelector(".theme-toggle");
  const btn = existing || el("button", {
    type: "button",
    class: "btn btn-secondary theme-toggle",
    onclick: () => toggleTheme(),
  });
  if (!existing) container.append(btn);
  mountedBtn = btn;
  syncButton();
  return btn;
}
