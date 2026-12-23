# FlowLens

Explore Mermaid diagrams, directed Graphviz DOT and IGM JSON offline. Use the CLI and GitHub Actions to review changes, detect new cycles and protect required routes.

[Live demo](https://izavdev.github.io/flowlens/) · [GitHub Releases](https://github.com/izavdev/flowlens/releases) · [Build from source](#run-locally) · [v0.7.0 notes](docs/releases/v0.7.0.md)

Download [FlowLens-v0.7.0.html](https://github.com/izavdev/flowlens/releases/download/v0.7.0/FlowLens-v0.7.0.html) from the release assets and open it in a desktop browser. No server or account is required. For Node.js 24, download [flowlens-v0.7.0.mjs](https://github.com/izavdev/flowlens/releases/download/v0.7.0/flowlens-v0.7.0.mjs). Verify either download with the [SHA-256 checksums](https://github.com/izavdev/flowlens/releases/download/v0.7.0/SHA256SUMS.txt).

## Try v0.7.0 locally

[Release notes and migration](docs/releases/v0.7.0.md) · [Sample PR](examples/review/README.md) · [GitHub Action](docs/github-action.md)

With Node.js 24 and Git, run the following from a source checkout.

```sh
npm ci
npm run demo:review
node dist/cli/flowlens.mjs analyze examples/parity/orders.mmd
```

Open `dist/review/blocked.md` to see why the proposed delivery route fails. Compare it with `dist/review/fixed.md`. The demo uses a temporary repository and does not post comments.

![Path Finder highlights an alternative delivery route through Retry](docs/path-finder.png)

## Try the v0.6 workspace

Open FlowLens and import [Service review](examples/service-review.flowlens.json) via **Files → Import workspace** in a fresh browser profile. Export existing work first. Import replaces the current project.

1. Press **Cmd/Ctrl + K** and search for **Orders API**. Open the alias to find OrderService in architecture.mmd.
2. Open **Entities → Workspace Insights**. Expand **Unresolved candidates** to inspect two suggested pairs.
3. In **Entity Matching**, select OrderService from architecture.mmd and reject the alias match with legacy.mmd. The older API is a separate service. One pair remains for independent review.
4. Open the legacy appearance from that pair. Use **←** to return to the original source line.

![Workspace search separates the alias from a legacy participant](docs/workspace-search.png)

[Read the v0.6.0 release notes](docs/releases/v0.6.0.md).

## Work with several documents

Build from source to try the local workspace. Select **Open files** or drop multiple Mermaid (.mmd, .mermaid, .txt), directed DOT (.dot, .gv) and IGM JSON files onto the page. Each opens in its own tab. Invalid diagrams stay editable. **+ New** creates a blank document. **Files** lists open and closed documents and lets you rename or delete them. Closing a tab keeps its draft. Deletion requires confirmation.

Switch tabs to return to a selection, search, node positions and camera. Changing the graph structure can trigger a fresh layout. **Compare** uses the active source as Before. **Copy from…** copies another document into the separate After draft. Editing After leaves that file unchanged. Switching documents exits comparison and keeps each document’s After draft.

### Find an entity across diagrams

Open **Entities** to browse appearances grouped by document, including closed tabs. Select a row to reopen the diagram, center the element and highlight its source line when available. IGM JSON may refer to a different source file, so its location is shown as metadata. Import errors and warnings remain visible in the catalog.

Try adding [Orders in DOT](examples/parity/orders.dot) alongside the Checkout example. Each Orders row belongs to its own document. Matching names or IDs never merge automatically. The catalog excludes grouping containers and state start/end markers. It is rebuilt from document sources on restore.

### Review matching suggestions

In **Entities → Entity Matching**, choose one appearance. Suggestions show matching IDs, normalized labels or aliases. Normalization ignores case, spaces, dots, hyphens and underscores. Check the document, type and source line before choosing **Confirm** or **Reject**. Use **Manual review** for differently named appearances. An alias only suggests candidates.

Confirmed links form a group. A rejected pair cannot join through another link. **Split** removes all direct confirmations for one member. **Remove** deletes one decision. **Undo** reverses up to 50 actions in the current session. Reload, project replacement and document deletion clear undo history.

A missing element or a changed type, diagram kind or label leaves the decision inactive and marked **Needs review**. Restoring the exact occurrence reactivates the link. Deleting a document removes its decisions. Renaming a file preserves them.

Try [the matching example](tests/fixtures/workspace-1.1.flowlens.json). Choose OrderService to see its confirmed deployment appearance and a rejected association with the legacy Orders API.

### Inspect a service with Entity Lens

Import [the OrderService workspace](tests/fixtures/workspace-1.2.flowlens.json), then open **Entities**, expand **architecture.mmd** and choose **Lens** beside OrderService. Four confirmed appearances contribute evidence. The rejected legacy Orders API stays separate.

- The headline counts each confirmed neighbor once, even when messages go both ways. Directional sections count neighbors separately and list the individual links. Undirected relationships have their own section.
- Select a sequence interaction to open the message line. Class members link through their class declaration. A diagram opens without line selection when the source location is absent or belongs to an IGM producer.
- Use **Bind lifecycle** to attach an available state diagram to the selected appearance. The confirmed group shares this lifecycle until split. Each state diagram has one owner. **Unbind** removes the assignment. Inactive bindings are flagged in the index.

### Search across files

Press **Cmd/Ctrl + K** or choose **Find** to search document names, entity labels, IDs and aliases, including closed tabs. Filter by file or type. Use ↑/↓ and Enter to jump to a result, or Escape to return to your previous control.

Try “Orders API” in the [sample workspace](tests/fixtures/workspace-1.2.flowlens.json). The exact alias opens OrderService in architecture.mmd. The participant with the same name in legacy.mmd is listed separately. Invalid drafts remain searchable by filename.

### Check workspace coverage

Open **Entities → Workspace Insights**. Expand a count to inspect its files or jump to a source line. In the [sample workspace](tests/fixtures/workspace-1.2.flowlens.json), five Mermaid files and one DOT file contain two confirmed groups (Checkout and OrderService), five single-document appearances and one unresolved pair.

Confirmed entities count groups across files. A candidate counts once per unordered pair of appearances and does not merge them. Rejected pairs disappear. Failed imports are listed separately from successful formats. Warnings indicate partial coverage. Missing evidence does not prove an entity is absent.

### Navigate between diagrams

Use **←** and **→** beside Find to revisit tabs and jumps from search or Entity Lens. Each visit remembers the camera, selection and source position. Closed tabs reopen by document ID, even after a rename. Deleted documents are skipped. A new jump clears the forward path.

History keeps up to 50 steps in memory. Reloading or replacing the workspace clears it. Going back keeps current edits and does not undo changes.

### Save, reopen and transfer a project

FlowLens autosaves to IndexedDB in this browser profile at this page path. Wait for **Saved locally** before closing. Reopening the same viewer restores document sources (including invalid drafts and closed tabs), open tabs, the active document and After drafts. Camera positions and analysis selections are temporary. A shared link opens a separate temporary workspace without loading or replacing your local project.

- **Files → Export workspace** downloads all document names and sources, including comments, aliases and match decisions, as `.flowlens.json`. Lifecycle bindings require Workspace 1.2. Without bindings, projects with matching decisions use 1.1 and other projects retain 1.0. These versions are independent of the IGM graph schema. The portable file omits comparison drafts, tab state and derived graphs. Review it before sending it to others.
- **Files → Import workspace** or dropping one workspace file validates it before asking to replace the current project. Existing drafts will be replaced on confirmation. Try the [Workspace 1.0 example](tests/fixtures/workspace-1.0.flowlens.json) with an intentionally broken JSON draft.
- **Files → Clear local session** deletes the saved copy and pauses autosave in this tab. The current documents stay open. **Enable autosave** saves them again.

Browser storage is local to the current profile. A different path, browser, private window or downloaded HTML file can have different storage. Keep a separate export. If storage is unavailable, full or changed by another tab, export your work before reloading.

## Try the Checkout example

The editor starts with [this diagram](examples/checkout.mmd).

```mermaid
flowchart LR
  Checkout --> Orders
  Orders --> DB[(Order store)]
  subgraph Delivery
    Queue --> Notifications
    Queue --> Retry
    Retry -->|requeue| Queue
    Retry --> Notifications
  end
  Orders --> Queue
```

1. Open **Path Finder**, choose **Checkout** and **Notifications**, then select **Alternative 1**. The extra hop passes through Retry.
2. Open **Cycle Detection** and select the group to highlight Queue → Retry → Queue.
3. Open **Impact Analysis**, select **Queue** and choose **Checkout** under Upstream to trace the path into the queue.

Tracing follows arrows. A route in a diagram alone cannot establish a runtime dependency.

## Find a path

Open **Path Finder** above a single flow graph. Enter **Checkout** and **Notifications** to highlight three hops through Orders and Queue. Type an ID or a unique label. Use the list to distinguish duplicate labels by ID. Swap the endpoints to check the reverse direction.

The shortest route counts edges. The route menu offers up to three loopless alternatives. A limited search can miss alternatives without affecting the shortest route. **Copy path** copies the selected node sequence. Editing the diagram clears the route.

## Focus on a neighborhood

Open **Focus Mode** on a flow graph. Pick a node from the list or click it on the canvas. Select **downstream** and set depth to 1 for immediate successors, or 0 for the selected node alone. Uncheck edge types to exclude them from traversal and display. Search covers visible nodes while focused.

Try **Checkout** at depth 2 in [the orders example](examples/parity/orders.mmd). Orders, Queue and Audit appear alongside Checkout. **Reset focus** restores the full graph, node positions and camera without changing the source. Opening Path Finder also exits focus.

## Collapse and expand groups

Try [nested groups](examples/groups.mmd). Click a group boundary or choose a group and press **Collapse**. The double outline shows a collapsed group and its node count. Boundary edges of the same type and direction are bundled. Hover a bundle to see original edge IDs. Choose **Checkout** → **Receipt** in Path Finder to trace through the group.

Click the collapsed group to expand it. Nested groups remember their state. **Expand all** restores the complete drawing. Entering Focus Mode, editing the source or switching to comparison clears folding. JSON exports and path calculations always use the original graph.

## Inspect directed cycles

![Delivery retry loop in the built-in example](docs/cycles.png)

Paste [the orders example](examples/parity/orders.mmd), open **Cycle Detection** and select the group to highlight Billing → Orders → Queue → Billing. Select it again to clear. The panel lists member IDs for each strongly connected group containing a directed cycle. It shows one example route per group. Several cycles can share a group, and the example can cover a subset of its members.

Analysis uses the full imported flow graph, including folded nodes. Directed self-loops count. Undirected edges are excluded. Opening Cycle Detection exits Focus Mode and Path Finder.

## Explore Graph Insights

In the Checkout example, delete the line `Retry -->|requeue| Queue` to break the cycle. Open **Graph Insights** and select the four-hop longest path to highlight Checkout → Orders → Queue → Retry → Notifications. Longest paths count edges and require a directed acyclic graph. A graph with tied longest paths shows one of them.

Try [the orders example](examples/parity/orders.mmd) for six nodes, six edges, two weak components, one isolate and one cyclic group. Filter **Degree ranking** to **Isolates** and select Archive to center and trace it. The filter changes the table only. Counts include folded nodes and exclude containers. Each parallel edge contributes separately, each self-loop contributes two ends, and undirected edges count once at each endpoint. Ties sort by ID.

## Inspect reachability with Impact Analysis

Open **Impact Analysis** and select Queue in [the orders example](examples/parity/orders.mmd). Downstream, Audit and Billing are one hop away. Orders is reachable via Billing. Select Orders to highlight Queue → Billing → Orders. Select Checkout upstream to see Checkout → Orders → Queue.

Each direction counts unique reachable nodes among all other non-container nodes in the full graph. A cycle never adds the starting node. A node reachable both ways can appear in both lists. Direct means one hop, indirect means the shortest path takes at least two. A lone node shows 0 of 0 (0%). The diagram describes possible paths. It cannot predict failures or simulate removing a service.

## Keyboard navigation and small screens

Use Tab to move between tools and Enter or Space to open a panel. Escape closes a panel and returns focus to its heading. Use the node selectors in Focus Mode and Impact Analysis to explore without clicking the canvas. Open import warnings to read the affected lines and press Escape to return to the warning button.

On narrow screens the tools use two columns. Scroll the workspace to reach the canvas below an open panel. See [performance measurements](docs/performance.md) for the benchmark and test conditions.

## Compare two flowcharts

![Checkout gains a route to Billing through Orders and Queue](docs/compare.png)

Choose **Compare** to copy the current diagram into **After** on first use. Add `Queue --> Billing` to After and select Checkout on the canvas or in **Trace from node**. The report shows the added edge and the new route through Orders and Queue. Exit and re-enter comparison to keep working with the same drafts.

Green marks additions, red marks removals and amber marks edits. The canvas overlays both versions for context. Each reachability calculation runs on its own version and shows one shortest path in arrow order. Losing one route while another survives changes the structure without losing reachability. Warnings link to source lines. Ambiguous parallel edge edits are listed separately. Sharing is available in single-diagram mode only.

## Run locally

Use the Node version in [.nvmrc](.nvmrc). With nvm installed, run these commands from the repository root.

```sh
nvm install
npm ci
npm run dev
```

Open the local URL printed by Vite. To make a standalone copy, run `npm run build` and open `dist/index.html` directly in a browser. That single file contains the viewer and license notices and works offline. Installing dependencies requires network access or a populated npm cache.

## Explore a Graphviz digraph

Paste the [Orders example](examples/orders.dot) or select **Open files** and choose a .dot or .gv file. Select Checkout, then **downstream**. In **Compare**, add `Queue -> Billing;` before the closing brace in After to see a new route from Checkout.

The [DOT importer](docs/importers.md#directed-dot) reads directed graphs, quoted IDs, edge chains and simple labels. It warns about unsupported constructs. Check the warning lines before drawing conclusions about reachability.

## Open and export IGM JSON

Choose **Export JSON** to save the graph, or **Open files** to add a saved graph in a new tab. You can also paste JSON into either comparison pane. Try the [minimal example](examples/checkout.igm.json) and [round-trip guide](docs/igm-json.md). The [versioned schema](schemas/igm-1.1.schema.json) ships inside the offline viewer.

## Save and share

Use workspace export for all source files. PNG export saves a picture only.

**Share** prepares a compressed copy of the active document only, including comments. Anyone with the link can recover the text. Review it before copying. A local HTML file produces only a fragment starting with `#` so your local path stays private. Append it to the address of another copy of FlowLens and open the combined address in a new tab. The viewer removes the fragment from the address bar on load. Long diagrams may exceed link limits, so share a source file instead when needed.

## Author and maintain diagrams

[Start with an existing repository, design a new system or update diagrams in a PR](docs/diagram-authoring.md). The guide covers shared IDs, workspace decisions and a worked example of adding a delivery step.

For agent-assisted setup, copy the [flowlens-init skill](.agents/skills/flowlens-init/SKILL.md) directory, including `agents/`, into `.agents/skills/` in the target repository. In a Codex session that has discovered the skill, try:

> $flowlens-init Prepare this repository for FlowLens. Start with how orders reach the delivery queue.

The skill looks for existing diagrams and indexes before writing. On a new project it documents a proposed view. On an existing project it links the relevant view and records evidence and gaps. You can ask for a plan only to preview the changes. The skill works without MCP and reports when CLI validation is unavailable.

## What parses

| Mermaid family | Explorer behavior |
| --- | --- |
| flowchart / graph | Directed paths, labeled edges and nested subgraphs |
| sequenceDiagram | Participants and ordered messages. Tracing may span alternative branches |
| stateDiagram / stateDiagram-v2 | States, transitions and composite states |
| classDiagram / classDiagram-v2 | Classes, namespaces and relationships |

The parsers implement subsets of Mermaid. Open the warning count to inspect skipped lines. Some styling, click directives and shape names are ignored without a warning. See the [fixture coverage and known gaps](src/corpus/README.md).

## Analyze a diagram from the terminal

To build the CLI from source, use Node.js 24 and install dependencies with npm ci.

```sh
npm run build:cli
node dist/cli/flowlens.mjs --help
node dist/cli/flowlens.mjs analyze examples/parity/orders.mmd
node dist/cli/flowlens.mjs analyze --input-format dot - < examples/parity/orders.dot
```

The generated file runs on its own. On macOS or Linux you can copy it to a directory on your PATH as an executable named `flowlens`. Rebuild the CLI after `npm run build`, which replaces dist. The version flag reports the repository package version.

`flowlens analyze <file|->` reads UTF-8 from a file or stdin. Detection uses the content. To override it, use `--input-format mermaid`, `dot` or `igm-json`. The orders example has six nodes, six edges, two weak components, one isolated node (Archive) and one cyclic group (Billing, Orders, Queue). The group lists member IDs in sorted order.

Metrics go to stdout. Warnings go to stderr with the source and line number. A partial graph returns 0 with warnings, so check diagnostics before trusting the counts. Invalid arguments, unreadable files, failed imports and inputs without nodes return 2 and no report. Run `npm run test:cli` to verify the standalone executable.

## Compare two diagrams from the terminal

Run `flowlens diff before.mmd after.mmd` for structural changes. Add `--from` and `--to` together to check reachability by node ID. For example, remove one edge in memory and compare the result with the original file.

```sh
sed '/Orders --> Queue/d' examples/parity/orders.mmd | node dist/cli/flowlens.mjs diff examples/parity/orders.mmd - --from Checkout --to Queue
```

```text
removed edge Orders → Queue [before examples/parity/orders.mmd:3]
Route: Checkout → Queue (lost)
  before: Checkout → Orders → Queue
  after: unreachable
```

Each input must be a compatible flow graph. One side can read stdin using `-`. Format detection runs independently unless `--input-format` overrides both sides. The report lists source locations when available. Ambiguous parallel edges appear as separate additions and removals with a warning on stderr.

Each reachable side shows a shortest path. A route is lost only when both endpoints remain and no path connects them. A missing endpoint or incomplete import prevents a definitive loss verdict. An unchanged reachability status can have different paths. Changes alone return 0. Invalid inputs and incompatible diagrams return 2 with no report.

## Check review rules

Pass an explicit [JSON rules file](examples/review-rules.json) to `diff`. No file is loaded implicitly. This example warns about new cycles and requires a path from Checkout to Queue.

```json
{
  "newCycles": "warn",
  "requiredRoutes": [
    { "from": "Checkout", "to": "Queue", "severity": "error" }
  ]
}
```

After building the CLI, remove one connection in memory and check the result. This command intentionally returns 1 and writes a Markdown report.

```sh
sed '/Orders --> Queue/d' examples/parity/orders.mmd | node dist/cli/flowlens.mjs diff examples/parity/orders.mmd - --rules examples/review-rules.json --format markdown > review.md
```

- `warn` is the default for new cycles and each declared route. Use `off` to disable a check or `error` to block on a confirmed violation. Unknown options and severities fail [configuration validation](schemas/rules-1.0.schema.json).
- **New cycles** require a directed connection absent from the original graph and a directed path back. The report shows one closed path per affected strongly connected component. Self-loops count. Relabeling an edge or adding another parallel edge in the same direction does not create a new connection.
- **Required routes** use node IDs in the proposed graph. Any reachable path satisfies the rule, even if the original path changed. An already broken route also violates the rule. A missing endpoint makes the check inconclusive.
- Import warnings on either side make enabled rules inconclusive. Check `policy.inconclusive` separately from `policy.blocked`. Disabled checks produce no findings.

| Exit | Meaning |
| --- | --- |
| 0 | No blocking violation. Inspect warnings and inconclusive checks. |
| 1 | At least one enabled error rule was violated. The report is still written. |
| 2 | Invalid configuration, invocation or input. Read stderr. |

## Review diagrams on GitHub

FlowLens includes a [read-only GitHub Action](docs/github-action.md). The [example workflow](.github/workflows/diagram-review.yml) compares the PR base and head, checks rules from the base and writes a Markdown job summary. The JSON report remains available to subsequent steps when a policy blocks the change. The [CI check](docs/github-action.md#ci-checks-and-line-annotations) annotates source lines and distinguishes warnings, policy failures and input errors. The [optional PR comment](docs/github-action.md#optional-pull-request-comment) summarizes changes and rule findings. It is off by default. Run `npm run test:action` for a local fork simulation and mock API checks.

## Export a CLI report

Use `--format text` (default), `--format json` or `--format markdown` on either command. Input detection is independent of the report format. After `npm run build:cli`, try these examples from the repository root.

```sh
node dist/cli/flowlens.mjs analyze examples/parity/orders.mmd --format json > analysis.json
sed '/Orders --> Queue/d' examples/parity/orders.mmd | node dist/cli/flowlens.mjs diff examples/parity/orders.mmd - --from Checkout --to Queue --format markdown > review.md
```

Without rules the CLI uses [report 1.0](schemas/report-1.0.schema.json). With `--rules` it uses [report 1.1](schemas/report-1.1.schema.json), adding a policy object with findings and evidence. Keep both schemas together for relative references. Report versions are independent of the application and IGM. A successful invocation writes one report to stdout. Check the process exit code before reading the report. Invalid inputs return 2 and leave stdout empty. Diagnostics still go to stderr.

- `inputs` records the detected format, file and line warnings, in before/after order for comparisons. Paths use forward slashes relative to the working directory. External absolute paths are reduced to the file name. Stdin is named `<stdin>`.
- `coverage` is `incomplete` when either importer emitted warnings. A zero exit code alone does not establish complete coverage.
- `analyze` includes counts, components, isolated nodes and cyclic groups in `insights`.
- `diff` includes changed elements with source locations when available, separate `ambiguities` for parallel edges and an optional `route` with evidence for both versions. No generated timestamps or unchanged elements are included.

Markdown escapes diagram text and includes review notes. Review the report before sharing. Labels, paths, node IDs and warnings can contain project information.

## Run the local MCP server

From a checkout with Node.js 24, run `npm ci` and `npm run build:core`.
Configure your MCP client to launch `node` with the absolute path to
`mcp/server.mjs` as its only argument. Rebuild the core after changing it
or running the viewer build, which clears `dist/`.

The read-only `graph_summary` tool accepts inline diagram text such as
`{"source":"flowchart LR\nA --> B"}` and returns the format and counts of
nodes, edges and warnings. It does not open files. The server reserves stdout
for MCP messages and exits when stdin closes. Run `npm run test:mcp` to
build the core and check the connection locally.

## Run FlowLens Core in Node.js

Run `npm run test:core` after installing dependencies. This builds and tests a standalone ES module. Run `npm run build:core` to rebuild it after a viewer build, which replaces dist. From the repository root run `node --input-type=module` with the following input via stdin.

```js
import { analyzeSource, reviewChanges } from "./dist/core/flowlens.mjs";

const before = { text: "flowchart LR\nA --> B", fileName: "before.mmd" };
const after = { text: before.text + "\nB --> A", fileName: "after.mmd" };
console.log(analyzeSource(after));
console.log(reviewChanges(before, after));
```

Check `ok` before consuming results and review warnings even on success. Both functions accept text with optional fileName and format. They exclude generated timestamps. For full graph documents use `compareSources`. See [CLI report formats](#export-a-cli-report).

## Use the graph core from TypeScript

The source entry point [src/core.ts](src/core.ts) works in Node without a browser or Cytoscape. From a TypeScript file at the repository root, try the following with tsx.

```ts
import { importGraph, traceFlow } from "./src/core";

const result = importGraph("flowchart LR\nCheckout --> Orders --> Queue");
if (result.ok) {
  console.log(traceFlow(result.doc, "Checkout", "down")?.nodeIds, result.warnings);
} else {
  console.error(result.message);
}
```

Use `traceFlow` for all highlighted nodes and edges, or `traverse` and `witness` for a shortest path. The starting node appears in the highlight set and is excluded from the reachable destinations. `validateGraph` checks IDs, references and containment cycles in an already typed document. It does not validate arbitrary JSON.

See the [importer contract](docs/importers.md) for format selection, source references and error handling. The built-in format IDs are `mermaid`, `dot` and `igm-json`.

## Contribute

Try the [equivalent graph examples](docs/importers.md#check-equivalent-inputs) with `npm run test:parity`, then pick up the [starter issue](docs/first-issue.md).

See [CONTRIBUTING](CONTRIBUTING.md) for checks and fixture instructions. FlowLens is licensed under [Apache-2.0](LICENSE). Bundled dependencies retain their [own notices](THIRD_PARTY_NOTICES.txt).
