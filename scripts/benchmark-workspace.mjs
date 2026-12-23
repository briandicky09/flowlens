import assert from "node:assert/strict";
import { Workspace, workspaceInsights, workspaceSearch } from "../src/core.ts";

const median = values => values.sort((a,b) => a-b)[Math.floor(values.length / 2)].toFixed(2);
console.log(process.version, process.platform, process.arch, "median ms, 7 runs after warmup");
for (const size of [10, 100]) {
  const docs = Array.from({length: size}, (_, i) => ({
    name: "service-" + i + ".mmd",
    source: "flowchart LR\n" + Array.from({length: 99}, (_, j) =>
      "S" + i + "_" + j + " --> S" + i + "_" + (j + 1)).join("\n"),
  }));
  const times = { initial: [], edit: [], search: [], insights: [] };
  for (let run = 0; run < 8; run++) {
    const start = performance.now();
    const ws = new Workspace("bench", "Services");
    for (const doc of docs) ws.add(doc);
    const all = ws.entities.all();
    const indexed = performance.now();
    ws.update("doc-1", { source: docs[0].source + "\nS0_99 --> Added" });
    const changed = ws.entities.forDocument("doc-1");
    const edited = performance.now();
    const hits = workspaceSearch(ws).search("Added");
    const searched = performance.now();
    const stats = workspaceInsights(ws);
    const end = performance.now();
    assert.equal(all.length, size * 100);
    assert.equal(changed.length, 101);
    assert.equal(hits.length, 1);
    assert.equal(stats.singles.length, all.length + 1);
    assert.equal(ws.entities.forDocument("doc-2")[0], all[100]);
    if (run) {
      times.initial.push(indexed - start);
      times.edit.push(edited - indexed);
      times.search.push(searched - edited);
      times.insights.push(end - searched);
    }
  }
  console.log(size, Object.fromEntries(Object.entries(times).map(([k,v]) => [k, median(v)])));
}
