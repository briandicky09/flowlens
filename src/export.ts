import { serializeGraph, type GraphDocument } from "./core";
import type { Core } from "cytoscape";

/** Local-date-and-time filename, e.g. flowlens-2026-07-11-143022.png. Pass `now` in tests to fix the date. */
export function timestampedFilename(ext: string, now: Date = new Date()): string {
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  const hh = String(now.getHours()).padStart(2, "0");
  const mm = String(now.getMinutes()).padStart(2, "0");
  const ss = String(now.getSeconds()).padStart(2, "0");
  return `flowlens-${y}-${m}-${d}-${hh}${mm}${ss}.${ext}`;
}

/** Trigger a browser download of a data: URI via a throwaway anchor element. */
export function downloadDataUrl(url: string, filename: string): void {
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
}

/**
 * Export the full diagram (ignoring current pan/zoom) as a 2x-scale PNG
 * on the blueprint indigo background, and trigger a download. Whatever
 * trace/search highlight classes are currently applied render into the
 * image, since Cytoscape styling is class-driven.
 */
export function exportPng(cy: Core): void {
  const url = cy.png({ full: true, scale: 2, bg: "#10141F" });
  downloadDataUrl(url, timestampedFilename("png"));
}

export function exportJson(doc: GraphDocument): void {
  const url = URL.createObjectURL(new Blob([serializeGraph(doc)], { type: "application/json" }));
  downloadDataUrl(url, timestampedFilename("json"));
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}
