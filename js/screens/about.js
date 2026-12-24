// Settings (C-about). Route #/about. Reset to empty sits behind a confirm dialog with the
// safe choice focused by default (CR-16 family, UX_STATES about reset).

import { S } from "../strings.js";
import { el } from "../lib.js";
import * as store from "../store.js";
import { frame } from "../data.js";
import { pageHead, section, openDialog, toast, notice, linkButton } from "../ui.js";
import { clearPictures } from "../images.js";
import { go } from "../router.js";
import { mountThemeToggle } from "../theme.js";

export function aboutScreen() {
  const errBox = el("div", { class: "summary-box", "aria-live": "polite" });

  async function doReset() {
    try {
      await clearPictures();
      store.resetAll();
    } catch (err) {
      console.error(err);
      errBox.replaceChildren(notice(S.about.storageFull, { kind: "warn" }));
      return;
    }
    toast(S.about.resetDone);
    go("/patients");
  }

  function openResetDialog() {
    openDialog({
      title: S.about.resetConfirmTitle,
      body: el("p", { text: S.about.resetConfirmBody }),
      actions: [
        { label: S.about.resetCancel, variant: "secondary", safe: true },
        { label: S.about.resetConfirm, variant: "destructive", onClick: doReset },
      ],
    });
  }

  const themeActions = el("div", { class: "action-bar" });
  mountThemeToggle(themeActions);

  const node = frame(
    pageHead(S.about.title),
    section(S.about.themeTitle, el("p", { text: S.about.themeNote }), themeActions),
    section(S.about.demoTitle, el("p", { text: S.about.demoBody })),
    section(S.about.storageTitle, el("p", { text: S.about.storageBody })),
    section(S.about.resetTitle,
      el("p", { text: S.about.resetBody }),
      el("div", { class: "action-bar" },
        el("button", { type: "button", class: "btn btn-destructive", onclick: openResetDialog }, S.about.resetButton)),
      errBox),
    el("p", { class: "muted", text: S.app.demoNote }),
  );
  return { title: S.meta.titles.about, node, nav: "about" };
}
