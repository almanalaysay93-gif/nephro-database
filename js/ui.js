// Shared UI pieces: toast with Undo (CR-14), native dialog with focus return (KB-05),
// form field and error summary (CR-16, A11Y-06/07), badges, empty states.

import { el, icon, uid } from "./lib.js";
import { S } from "./strings.js";

// ---- Toast ------------------------------------------------------------------

const TOAST_MS = 6000;
// Exit fade length is read from --dur-fast (tokens.css), so reduced motion gives 0 ms.
function exitMs() {
  const raw = getComputedStyle(document.documentElement).getPropertyValue("--dur-fast").trim();
  const value = parseFloat(raw);
  if (!Number.isFinite(value)) return 120;
  return raw.endsWith("ms") ? value : value * 1000;
}

// After Undo, focus goes to the page h1 (KB-07 style), not to the removed button.
function focusAfterUndo() {
  const main = document.getElementById("main");
  const target = (main && main.querySelector("h1")) || main;
  if (!target) return;
  if (!target.hasAttribute("tabindex")) target.setAttribute("tabindex", "-1");
  target.focus({ preventScroll: true });
}
let toastState = null;

function toastRoot() {
  let root = document.getElementById("toast-root");
  if (!root) {
    root = el("div", { id: "toast-root", class: "toast-root" });
    document.body.append(root);
  }
  return root;
}

function dismissToast() {
  if (!toastState) return;
  clearTimeout(toastState.timer);
  const node = toastState.node;
  toastState = null;
  node.classList.add("is-leaving");
  setTimeout(() => node.remove(), exitMs());
}

function startTimer(remaining) {
  if (!toastState) return;
  clearTimeout(toastState.timer);
  toastState.started = Date.now();
  toastState.timer = setTimeout(dismissToast, remaining);
}

function pauseTimer() {
  if (!toastState || toastState.paused) return;
  toastState.paused = true;
  clearTimeout(toastState.timer);
  toastState.remaining -= Date.now() - toastState.started;
}

function resumeTimer() {
  if (!toastState || !toastState.paused) return;
  toastState.paused = false;
  startTimer(Math.max(toastState.remaining, 0));
}

// One toast at a time. undo: optional function that restores the previous state.
export function toast(message, { undo } = {}) {
  dismissToast();
  const node = el("div", { class: "toast", role: "status", "aria-live": "polite" });
  node.append(el("p", { class: "toast-text", text: message }));
  if (undo) {
    const undoBtn = el("button", {
      type: "button",
      class: "toast-action",
      onclick: () => {
        dismissToast();
        undo();
        focusAfterUndo();
      },
    }, S.common.undo);
    node.append(undoBtn);
  }
  node.addEventListener("mouseenter", pauseTimer);
  node.addEventListener("mouseleave", resumeTimer);
  node.addEventListener("focusin", pauseTimer);
  node.addEventListener("focusout", resumeTimer);
  toastRoot().append(node);
  toastState = { node, timer: null, started: Date.now(), remaining: TOAST_MS, paused: false };
  // Save handlers call go() immediately after toast(). Keep the success message
  // on the destination screen, then clear it when the user navigates away.
  if (!undo) {
    const state = toastState;
    queueMicrotask(() => { state.hash = location.hash; });
  }
  startTimer(TOAST_MS);
}

window.addEventListener("hashchange", () => {
  if (toastState?.hash !== undefined && toastState.hash !== location.hash) dismissToast();
});

export function clearToast() {
  dismissToast();
}

// ---- Dialog -----------------------------------------------------------------
// actions: [{ label, variant: "primary"|"secondary"|"destructive", safe, onClick }]
// safe: the default-focus action. scrimClose: only non-destructive sheets close on scrim tap.

export function openDialog({ title, body, actions = [], scrimClose = false, onCancel }) {
  const opener = document.activeElement;
  const titleId = uid("dlg");
  const dialog = el("dialog", { class: "dialog", "aria-labelledby": titleId });
  const header = el("h2", { id: titleId, class: "dialog-title", text: title });
  const content = el("div", { class: "dialog-body" }, body ? body : null);
  const buttons = el("div", { class: "dialog-actions" });
  let safeBtn = null;
  let closed = false;

  function close() {
    if (closed) return;
    closed = true;
    dialog.close();
    dialog.remove();
    if (opener && opener.isConnected && typeof opener.focus === "function") opener.focus();
  }

  for (const action of actions) {
    const btn = el("button", {
      type: "button",
      class: `btn btn-${action.variant || "secondary"}`,
      onclick: () => {
        close();
        if (action.onClick) action.onClick();
      },
    }, action.label);
    if (action.safe) safeBtn = btn;
    buttons.append(btn);
  }

  dialog.append(header, content, buttons);
  dialog.addEventListener("cancel", (event) => {
    event.preventDefault();
    close();
    if (onCancel) onCancel();
  });
  if (scrimClose) {
    dialog.addEventListener("click", (event) => {
      if (event.target === dialog) close();
    });
  }
  document.body.append(dialog);
  dialog.showModal();
  (safeBtn || dialog.querySelector("button, a[href]") || dialog).focus();
  return { close };
}

// ---- Forms ------------------------------------------------------------------

// Builds label, control, hint and error for one field. Returns { wrap, control, setError }.
export function field({ id, label, control, hint, required = false, optionalText }) {
  const hintId = hint ? `${id}-hint` : null;
  const errId = `${id}-error`;
  const labelNode = el("label", { class: "field-label", for: id },
    label,
    required ? el("span", { class: "field-req", text: ` ${S.common.required}` }) : null,
    optionalText ? el("span", { class: "field-optional", text: ` ${optionalText}` }) : null);
  const hintNode = hint ? el("p", { class: "field-hint", id: hintId, text: hint }) : null;
  const errNode = el("p", { class: "field-error", id: errId, hidden: true });
  control.id = id;
  const describedBy = [hintId, errId].filter(Boolean).join(" ");
  control.setAttribute("aria-describedby", describedBy);
  const wrap = el("div", { class: "field" }, labelNode, hintNode, control, errNode);
  return {
    wrap,
    control,
    setError(message) {
      if (message) {
        errNode.textContent = "";
        errNode.append(icon("warning"), el("span", { text: message }));
        errNode.hidden = false;
        control.setAttribute("aria-invalid", "true");
      } else {
        errNode.textContent = "";
        errNode.hidden = true;
        control.removeAttribute("aria-invalid");
      }
    },
  };
}

// Error summary: role=alert, focused on submit, each item links to its field (A11Y-07).
export function errorSummary(items, heading) {
  const list = el("ul", { class: "error-list" },
    items.map((item) => el("li", null, el("a", { href: `#${item.id}`, onclick: (e) => {
      e.preventDefault();
      const target = document.getElementById(item.id);
      if (target) target.focus();
    } }, item.text))));
  return el("div", { class: "error-summary", role: "alert", tabindex: "-1" },
    el("p", { class: "error-summary-title" }, icon("warning"), el("span", { text: heading })),
    list);
}

// ---- Page furniture ---------------------------------------------------------

export function pageHead(titleText, { back, backLabel, level = 1 } = {}) {
  const children = [];
  if (back) children.push(el("a", { class: "back-link", href: back }, icon("chevronLeft"), el("span", { text: backLabel })));
  const heading = el(level === 1 ? "h1" : "h2", { class: "page-title", tabindex: level === 1 ? "-1" : undefined, text: titleText });
  children.push(heading);
  return el("header", { class: "page-head" }, children);
}

export function badge(text, kind = "neutral", iconName = null) {
  return el("span", { class: `badge badge-${kind}` }, iconName ? icon(iconName) : null, el("span", { text }));
}

export function emptyState(title, body, action) {
  return el("div", { class: "empty" },
    el("h2", { class: "empty-title", text: title }),
    body ? el("p", { class: "empty-body", text: body }) : null,
    action || null);
}

export function notice(text, { kind = "info", focusable = false, id } = {}) {
  return el("div", {
    class: `notice notice-${kind}`,
    role: "status",
    tabindex: focusable ? "-1" : undefined,
    id,
  }, icon(kind === "warn" ? "warning" : "info"), el("p", { text }));
}

export function section(titleText, ...children) {
  return el("section", { class: "section" }, el("h2", { class: "section-title", text: titleText }), ...children);
}

// extra.class is merged with the btn classes, never allowed to replace them.
function btnClass(variant, extraClass) {
  return ["btn", `btn-${variant}`, extraClass].filter(Boolean).join(" ");
}

export function linkButton(href, text, variant = "secondary", extra = {}) {
  const { class: extraClass, ...rest } = extra;
  return el("a", { ...rest, class: btnClass(variant, extraClass), href }, text);
}

export function button(text, onClick, variant = "secondary", extra = {}) {
  const { class: extraClass, ...rest } = extra;
  return el("button", { type: "button", onclick: onClick, ...rest, class: btnClass(variant, extraClass) }, text);
}

export function timeEl(iso) {
  return el("time", { datetime: iso });
}
