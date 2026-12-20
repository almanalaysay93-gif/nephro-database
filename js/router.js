// Hash router. Relative URLs only; works from any static subpath (BUILD_BRIEF).
// Each screen returns { title, node, nav, focus?, teardown? }.
// On every route change: document.title from strings meta.titles and focus on the h1 (CR-18, KB-07).

import { clear } from "./lib.js";

const routes = [];
let current = null;
let currentHash = null;
let mainEl = null;

export function route(pattern, handler) {
  const names = [];
  const re = new RegExp(
    "^" +
      pattern.replace(/:([a-zA-Z]+)/g, (_, name) => {
        names.push(name);
        return "([^/]+)";
      }) +
      "$",
  );
  routes.push({ re, names, handler });
}

function match(path) {
  for (const r of routes) {
    const m = r.re.exec(path);
    if (m) {
      const params = {};
      r.names.forEach((n, i) => {
        params[n] = decodeURIComponent(m[i + 1]);
      });
      return { handler: r.handler, params };
    }
  }
  return null;
}

export function currentPath() {
  const raw = location.hash.replace(/^#/, "");
  const [path] = raw.split("?");
  return path || "/patients";
}

export function queryParams() {
  const raw = location.hash.replace(/^#/, "");
  const idx = raw.indexOf("?");
  const out = {};
  if (idx === -1) return out;
  new URLSearchParams(raw.slice(idx + 1)).forEach((v, k) => {
    out[k] = v;
  });
  return out;
}

export function go(path) {
  location.hash = `#${path}`;
}

// Re-renders the current route without moving focus or scroll.
export function refresh() {
  if (current) render(false);
}

function setNav(name) {
  document.querySelectorAll("[data-nav]").forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

function render(moveFocus) {
  const path = currentPath();
  const found = match(path);
  if (!found) {
    location.hash = "#/patients";
    return;
  }
  if (current && current.teardown) current.teardown();
  current = null;
  const result = found.handler(found.params);
  current = result;
  clear(mainEl);
  // Motion hook (motion.css): fade only on a route change, never on refresh. Screens with
  // the focusable invalidation banner (role=status, tabindex=-1, CR-22) get no motion class.
  if (moveFocus && result.node instanceof Element) {
    const banner = '[role="status"][tabindex="-1"]';
    if (!result.node.matches(banner) && !result.node.querySelector(banner)) {
      result.node.classList.add("motion-route");
    }
  }
  mainEl.append(result.node);
  document.title = result.title;
  setNav(result.nav || "patients");
  if (moveFocus) {
    window.scrollTo(0, 0);
    const target = result.focus || mainEl.querySelector("h1");
    if (target) target.focus({ preventScroll: true });
    else mainEl.focus();
  }
}

export function start(main) {
  mainEl = main;
  window.addEventListener("hashchange", () => {
    if (location.hash === currentHash) return;
    currentHash = location.hash;
    render(true);
  });
  currentHash = location.hash;
  if (!location.hash) location.hash = "#/patients";
  render(true);
}

export function currentIsForm() {
  return Boolean(current && current.form);
}

export function currentPathIs(path) {
  return currentPath() === path;
}
