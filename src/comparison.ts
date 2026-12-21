import {
  compareGraphs, importGraph, indexGraph, pathChanges, witness,
  type GraphDocument, type GraphNode, type GraphEdge, type DiffEntry, type Direction,
} from "./core";

const report = document.querySelector<HTMLElement>("#changes")!;
const issues = document.querySelector<HTMLElement>("#issues")!;
const paths = document.querySelector<HTMLElement>("#paths")!;
const focus = document.querySelector<HTMLSelectElement>("#path-node")!;
const markers = { added: "+ Added", removed: "− Removed", modified: "~ Modified", unchanged: "Unchanged" };

function row(parent: HTMLElement, text: string, className = "") {
  const item = document.createElement("li");
  item.textContent = text;
  item.className = className;
  parent.append(item);
}

function describe(entry: DiffEntry<GraphNode> | DiffEntry<GraphEdge>) {
  const item = entry.right ?? entry.left!;
  const name = "source" in item
    ? item.source + (item.directed ? " → " : " ↔ ") + item.target
    : item.id;
  const fields = entry.changedFields?.map(key => {
    const oldValue = Reflect.get(entry.left!, key) ?? "∅";
    const newValue = Reflect.get(entry.right!, key) ?? "∅";
    return `${key}: ${oldValue} → ${newValue}`;
  });
  const detail = fields?.join(", ") ?? (item.label !== name ? item.label : "");
  return `${markers[entry.status]} · ${name}${detail ? " · " + detail : ""}`;
}

function warn(editor: HTMLTextAreaElement, side: string, line: number, message: string) {
  const button = document.createElement("button");
  button.textContent = `${side} · line ${line} · ${message}`;
  button.onclick = () => {
    const lines = editor.value.split("\n");
    const offset = lines.slice(0, line - 1).reduce((n, s) => n + s.length + 1, 0);
    editor.focus();
    editor.setSelectionRange(offset, offset + (lines[line - 1]?.length ?? 0));
    editor.scrollTop = Math.max(0, (line - 2) * parseFloat(getComputedStyle(editor).lineHeight));
  };
  issues.append(button);
}

export function prepareComparison(before: HTMLTextAreaElement, after: HTMLTextAreaElement) {
  const left = importGraph(before.value);
  const right = importGraph(after.value);
  issues.replaceChildren();
  report.replaceChildren();
  paths.replaceChildren();
  focus.replaceChildren(new Option("Select a node…", ""));
  if (left.warnings.length || right.warnings.length) {
    issues.textContent = "Incomplete comparison · check the source";
    for (const w of left.warnings) warn(before, "Before", w.line, w.message);
    for (const w of right.warnings) warn(after, "After", w.line, w.message);
  }
  if (!left.ok || !right.ok) {
    for (const [result, editor, side] of [[left, before, "Before"], [right, after, "After"]] as const) {
      if (result.ok) continue;
      if (result.line) warn(editor, side, result.line, result.message);
      else row(report, side + " · " + result.message);
    }
    row(report, "Comparison stopped. Fix the input and retry.");
    return null;
  }
  const result = compareGraphs(left.doc, right.doc, { left: left.warnings, right: right.warnings });
  if (!result.ok || !before.value.trim() || !after.value.trim() ||
      !left.doc.nodes.length || !right.doc.nodes.length) {
    row(report, result.ok ? "Enter two non-empty flowcharts." : "Comparison requires two compatible flowcharts.");
    return null;
  }
  const { diff, ambiguities } = result;
  for (const group of ambiguities) {
    row(report, `Ambiguous parallel edges · ${group.source} / ${group.target}. Shown separately.`, "modified");
  }
  const statuses = new Map<string, string>();
  for (const item of [...diff.nodes, ...diff.edges]) {
    if (item.status === "unchanged") continue;
    row(report, describe(item), item.status);
    statuses.set(item.id, item.status);
  }
  if (!report.childElementCount) row(report, "No structural changes in parsed input.");

  // This union is for drawing only. Keep the diff ID when ordinals are reused.
  const union: GraphDocument = {
    ...right.doc,
    nodes: diff.nodes.map(n => n.right ?? n.left!),
    edges: diff.edges.map(e => ({ ...(e.right ?? e.left!), id: e.id })),
  };
  for (const node of union.nodes) {
    if (node.kind !== "container") focus.add(new Option(node.label === node.id ? node.id : node.label + " (" + node.id + ")", node.id));
  }
  return { union, statuses, left: indexGraph(left.doc), right: indexGraph(right.doc) };
}

export function showPaths(pair: NonNullable<ReturnType<typeof prepareComparison>>, id: string, mode: Direction | "both") {
  paths.replaceChildren();
  focus.value = id;
  if (!id) return;
  const directions: Direction[] = mode === "both" ? ["down", "up"] : [mode];
  for (const direction of directions) {
    const { left, right, changes } = pathChanges(pair.left, pair.right, id, direction);
    const title = direction === "down" ? "Downstream" : "Upstream";
    if (!changes.length) {
      const message = !left ? "After only · no paths" : !right ? "Before only · no paths" : "No reachability changes";
      row(paths, title + " · " + message);
    }
    for (const { status, destination, tree } of changes) {
      const label = { new: "+ New", lost: "− Lost", before: "Before only", after: "After only" }[status];
      row(paths, [label, title, witness(tree, destination, direction).join(" → ")].join(" · "),
        status === "new" ? "added" : status === "lost" ? "removed" : "");
    }
  }
}
