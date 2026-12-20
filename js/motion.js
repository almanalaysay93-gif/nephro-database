import { animate } from "./vendor/anime.esm.min.js";

// Motion for the Nephro Database demo. Anime.js, View Transitions, IntersectionObserver
// and matchMedia. Importing this module has no side effects; nothing modifies the DOM until
// NephroMotion.init() or NephroMotion.navigate() is called. Motion CSS lives in css/motion.css.

const REDUCE_QUERY = "(prefers-reduced-motion: reduce)";

// Reveal allowlist (PLAN section 2). Alerts, forms, status, toasts and the DEMO band are never
// hidden, even when they sit inside a target.
const REVEAL_TARGETS = ".dash-kpi, .dash-panel:not(.dash-alerts), .dash-group, .patient-item";
const EXCLUDED = "form, [role='alert'], [role='status'], .notice, .error-summary, .toast, #toast-root, .demo-band, .dash-alerts";

// A target is hidden only if it starts below this fraction of the viewport height. That is the
// bottom edge of the observer root (rootMargin -6%), so nothing hidden is already intersecting.
const HIDE_BELOW_FRACTION = 0.94;
const IO_OPTIONS = { threshold: 0.12, rootMargin: "0px 0px -6% 0px" };
const STAGGER_STEP_MS = 24;
const STAGGER_MAX_STEPS = 4;
const WATCHDOG_MS = 100;

let initialised = false;
let observer = null;
let revealRoot = null;
let flushPending = null;
let activeTransition = null;
// Nodes that are never hidden again: revealed, excluded, or above the fold at render time.
const settled = new WeakSet();

function reduceMotion() {
  return typeof window.matchMedia === "function" && window.matchMedia(REDUCE_QUERY).matches;
}

// Delegate so buttons created on route changes and in dialogs work immediately.
const controls = "button, .btn, [role=button], input:is([type=submit],[type=button],[type=reset]), .sidebar-link, .nav-item, .dash-day, .chart-tab, summary";
const presses = new WeakMap();

function pressControl(event) {
  if (event.type === "pointerdown" && (event.button !== 0 || !event.isPrimary)) return;
  // Keyboard and assistive clicks have no preceding pointerdown.
  if (event.type === "click" && event.detail !== 0) return;
  const control = event.target.closest?.(controls);
  if (!control || control.matches(':disabled, [aria-disabled="true"]') || reduceMotion()) return;
  presses.get(control)?.revert();
  const press = animate(control, {
    keyframes: [
      { scale: 0.94, translateY: 2, duration: 75, ease: "outQuad" },
      { scale: 1, translateY: 0, duration: 230, ease: "outBack(1.6)" },
    ],
    onComplete(animation) {
      animation.revert();
      presses.delete(control);
    },
  });
  presses.set(control, press);
}

function motionOn() {
  return document.documentElement.classList.contains("js-motion");
}

function clearDelay(event) {
  if (event.target === event.currentTarget) event.currentTarget.style.transitionDelay = "";
}

function onIntersect(entries, io) {
  let step = 0;
  for (const entry of entries) {
    if (!entry.isIntersecting) continue;
    const node = entry.target;
    io.unobserve(node);
    settled.add(node);
    node.style.transitionDelay = `${Math.min(step, STAGGER_MAX_STEPS) * STAGGER_STEP_MS}ms`;
    node.addEventListener("transitionend", clearDelay);
    node.classList.add("is-in");
    step += 1;
  }
}

// Focus must never wait for a reveal: a focused hidden target is shown at once, with no animation.
function revealOnFocus(event) {
  const target = event.target instanceof Element ? event.target.closest(".reveal:not(.is-in)") : null;
  if (!target) return;
  if (observer) observer.unobserve(target);
  settled.add(target);
  target.style.transition = "none";
  target.classList.add("is-in");
  void target.offsetHeight; // commit the final state with no transition
  target.style.transition = "";
}

function disconnectReveals() {
  if (observer) {
    observer.disconnect();
    observer = null;
  }
  if (revealRoot) {
    revealRoot.removeEventListener("focusin", revealOnFocus);
    revealRoot = null;
  }
}

// Called inside every commit, after the DOM is updated. Reads layout, writes only classes.
function observeRevealTargets() {
  disconnectReveals();
  const main = document.getElementById("main");
  if (!main || !motionOn() || typeof IntersectionObserver !== "function") return;
  const limit = window.innerHeight * HIDE_BELOW_FRACTION;
  const pending = [];
  for (const node of main.querySelectorAll(REVEAL_TARGETS)) {
    if (settled.has(node) || node.classList.contains("is-in")) continue;
    if (node.closest(EXCLUDED) || node.querySelector(EXCLUDED)) {
      settled.add(node);
      continue;
    }
    if (node.getBoundingClientRect().top < limit) {
      settled.add(node);
      continue;
    }
    pending.push(node);
  }
  if (!pending.length) return;
  observer = new IntersectionObserver(onIntersect, IO_OPTIONS);
  revealRoot = main;
  main.addEventListener("focusin", revealOnFocus);
  for (const node of pending) {
    node.classList.add("reveal");
    observer.observe(node);
  }
}

export const NephroMotion = {
  // Once, from main.js after registerRoutes(). Idempotent. Adds html.js-motion unless the user
  // prefers reduced motion. One change listener follows the preference at runtime.
  init() {
    if (initialised) return;
    initialised = true;
    document.addEventListener("pointerdown", pressControl, true);
    document.addEventListener("click", pressControl, true);
    const root = document.documentElement;
    if (typeof window.matchMedia !== "function") {
      root.classList.add("js-motion");
      return;
    }
    const query = window.matchMedia(REDUCE_QUERY);
    if (!query.matches) root.classList.add("js-motion");
    const onChange = (event) => {
      if (event.matches) {
        root.classList.remove("js-motion");
        disconnectReveals();
        for (const node of document.querySelectorAll(".reveal")) {
          node.classList.remove("reveal", "is-in");
          node.style.transitionDelay = "";
        }
      } else {
        root.classList.add("js-motion");
        observeRevealTargets();
      }
    };
    if (typeof query.addEventListener === "function") query.addEventListener("change", onChange);
    else query.addListener(onChange);
  },

  // The only way router.js writes #main. update() is the synchronous DOM commit (clear, append,
  // title, nav, page position, focus). It runs once: inside a View Transition when one is used, otherwise
  // directly. Reveal targets are re-scanned after every commit.
  navigate(update, opts) {
    if (typeof update !== "function") return;
    const direction = opts && opts.direction ? opts.direction : "none";
    const animate = Boolean(opts && opts.animate) && !reduceMotion();
    const root = document.documentElement;

    // An earlier update that has not run yet must not be dropped; run it now.
    if (flushPending) flushPending();

    let committed = false;
    let watchdog = 0;
    const commit = () => {
      if (committed) return;
      committed = true;
      clearTimeout(watchdog);
      if (flushPending === commit) flushPending = null;
      update();
      observeRevealTargets();
    };
    flushPending = commit;

    const runPlain = () => {
      commit();
      if (animate) {
        const main = document.getElementById("main");
        const screen = main ? main.firstElementChild : null;
        if (screen) screen.classList.add("motion-route");
      }
    };

    // Below the sidebar breakpoint, keep the fixed bottom nav above the in-place fade.
    const desktop = window.matchMedia?.("(min-width: 1024px)").matches;
    if (!animate || !desktop || typeof document.startViewTransition !== "function") {
      runPlain();
      return;
    }

    let transition;
    root.dataset.motionDir = direction;
    try {
      transition = document.startViewTransition(() => commit());
    } catch (error) {
      delete root.dataset.motionDir;
      runPlain();
      return;
    }

    activeTransition = transition;
    const clearDirection = () => {
      if (activeTransition === transition) {
        activeTransition = null;
        delete root.dataset.motionDir;
      }
    };
    transition.finished.then(clearDirection, clearDirection);
    transition.ready.catch(() => {});
    transition.updateCallbackDone.catch((error) => {
      // A failing update must stay visible: rethrow outside the promise chain.
      setTimeout(() => {
        throw error;
      }, 0);
    });
    // Safety net: if the browser has not called the update within WATCHDOG_MS (for example in a
    // background tab), commit directly. The committed flag stops a second commit.
    watchdog = setTimeout(commit, WATCHDOG_MS);
  },
};
