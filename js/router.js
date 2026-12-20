// Hash router. Relative URLs only; works from any static subpath (BUILD_BRIEF).
// Each screen returns { title, node, nav, focus?, teardown? }.
// On every route change: document.title from strings meta.titles and focus on the h1 (CR-18, KB-07).
// Route renders go through NephroMotion.navigate (js/motion.js), which owns the animation.
// Scroll memory (PLAN 3.1, D2): the router is the only scroll writer. Back restores the position
// saved for that hash; forward and new navigations go to top.

import { clear } from "./lib.js";
import { NephroMotion } from "./motion.js";

const routes = [];
let current = null;
let currentHash = null;
let mainEl = null;
// Visited hashes, oldest first. Used only to tell a back step from a forward step.
const hashStack = [];
const HASH_STACK_LIMIT = 200;
// Scroll position saved per hash when leaving it.
const scrollMemory = new Map();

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
  return path && path !== "/" ? path : "/dashboard";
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

// Re-renders the current route without moving focus or scroll, and without animation.
export function refresh() {
  if (current) render(false, "none");
}

function setNav(name) {
  document.querySelectorAll("[data-nav]").forEach((a) => {
    if (a.dataset.nav === name) a.setAttribute("aria-current", "page");
    else a.removeAttribute("aria-current");
  });
}

// Cheap detection (PLAN 3.1): a hash equal to the entry just below the top of our stack is a back
// step. A link that returns to an earlier hash (A, B, then A again) therefore reads as back.
function traversalDirection(hash) {
  if (hashStack.length >= 2 && hashStack[hashStack.length - 2] === hash) {
    hashStack.pop();
    return "back";
  }
  hashStack.push(hash);
  if (hashStack.length > HASH_STACK_LIMIT) hashStack.shift();
  return "forward";
}

// moveFocus is true only for a real route change (hashchange or first load).
// direction: "back" | "forward" | "none". Route change animates unless the screen is a banner.
function render(moveFocus, direction) {
  const path = currentPath();
  const found = match(path);
  if (!found) {
    location.hash = "#/dashboard";
    return;
  }
  if (current && current.teardown) current.teardown();
  current = null;
  const result = found.handler(found.params);
  current = result;
  // Screens with the focusable invalidation banner (role=status, tabindex=-1, CR-22) do not animate.
  const banner = '[role="status"][tabindex="-1"]';
  const isBanner =
    result.node instanceof Element && (result.node.matches(banner) || Boolean(result.node.querySelector(banner)));
  const hash = location.hash;
  const restoreY = moveFocus && direction === "back" ? (scrollMemory.get(hash) ?? 0) : 0;
  // Reset to top before the transition captures the outgoing page (PLAN R-VT-1). Not painted as a
  // separate frame; the commit below places the scroll for the new route.
  if (moveFocus && window.scrollY > 0) window.scrollTo(0, 0);

  const update = () => {
    clear(mainEl);
    mainEl.append(result.node);
    document.title = result.title;
    setNav(result.nav || "patients");
    if (moveFocus) {
      window.scrollTo(0, restoreY);
      const target = result.focus || mainEl.querySelector("h1");
      // preventScroll: focus must not fight the restored position.
      if (target) target.focus({ preventScroll: true });
      else mainEl.focus();
    }
  };
  NephroMotion.navigate(update, {
    direction: moveFocus ? direction : "none",
    animate: moveFocus && !isBanner,
  });
}

export function start(main) {
  mainEl = main;
  // The router restores scroll itself (back only). The browser must not do it first.
  if ("scrollRestoration" in history) history.scrollRestoration = "manual";
  window.addEventListener("hashchange", () => {
    if (location.hash === currentHash) return;
    // Save the position of the page being left. Read only, before any DOM change.
    if (currentHash !== null) scrollMemory.set(currentHash, window.scrollY);
    const direction = traversalDirection(location.hash);
    currentHash = location.hash;
    render(true, direction);
  });
  // replaceState: no extra history entry and no hashchange, so the first load does not animate.
  if (!location.hash) history.replaceState(null, "", "#/dashboard");
  currentHash = location.hash;
  hashStack.push(currentHash);
  render(true, "none");
}

export function currentIsForm() {
  return Boolean(current && current.form);
}

export function currentPathIs(path) {
  return currentPath() === path;
}
