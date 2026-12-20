import { decodeSource, encodeSource } from "./url-hash";

export function initSharing(source: HTMLTextAreaElement, sample: string) {
  const share = document.querySelector<HTMLButtonElement>("#share")!;
  const dialog = document.querySelector<HTMLDialogElement>("#share-dialog")!;
  const link = document.querySelector<HTMLInputElement>("#share-link")!;
  const copy = document.querySelector<HTMLButtonElement>("#copy-link")!;
  const status = document.querySelector<HTMLElement>("#copy-status")!;
  const error = document.querySelector<HTMLElement>("#link-error")!;
  const local = location.protocol === "file:";

  const hash = location.hash.slice(1);
  if (hash) {
    history.replaceState(history.state, "", location.href.split("#")[0]);
    const decoded = decodeSource(hash);
    error.hidden = decoded !== null;
    source.value = decoded ?? "";
  } else {
    source.value = sample;
  }

  share.disabled = !source.value.trim();
  source.addEventListener("input", () => {
    error.hidden = true;
    share.disabled = !source.value.trim();
  });

  if (local) {
    document.querySelector<HTMLElement>("#file-help")!.hidden = false;
    copy.textContent = "Copy fragment";
  }

  share.addEventListener("click", () => {
    // Never include local paths, credentials or query parameters in a share link.
    const base = local ? "" : location.origin + location.pathname;
    link.value = base + "#" + encodeSource(source.value);
    status.textContent = "";
    dialog.showModal();
  });
  dialog.addEventListener("close", () => { link.value = ""; });
  copy.addEventListener("click", async () => {
    try {
      await navigator.clipboard.writeText(link.value);
      status.textContent = local ? "Fragment copied." : "Link copied.";
    } catch {
      status.textContent = "Clipboard unavailable. Copy the selected text manually.";
      link.select();
    }
  });
}
