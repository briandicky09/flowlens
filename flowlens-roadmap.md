# FlowLens technical roadmap

FlowLens is a Mermaid-first, open-source graph explorer. [v0.7.0](https://github.com/izavdev/flowlens/releases/tag/v0.7.0) is public.

This file defines implementation order and release criteria. See [handover](flowlens-handover.md) for implementation notes. Release numbers describe the application. The [Intermediate Graph Model (IGM)](src/graph-model.ts) has its own version.

| Milestone | Indicative window | User-visible outcome |
| --- | --- | --- |
| v0.1 | Existing baseline | Explore a single Mermaid diagram |
| v0.2 | Weeks 1–3 | Run the open-source explorer locally and share a diagram intentionally |
| v0.3 | Weeks 4–7 | Compare two Mermaid flowcharts and explain changes in reachability |
| v0.4 | Released | Explore equivalent graphs from Mermaid, IGM JSON and directed DOT |
| v0.5 | Released | Find paths, focus a neighborhood, inspect cycles and explain reachability |
| v0.6 | Released | Explore a service across documents through confirmed entity links |
| v0.7 | Released | Review graph changes locally and in GitHub pull requests |

Earlier windows are historical planning estimates. The active milestone uses numbered tasks and acceptance checks. A **GATE** records a decision for the maintainer. Unchecked items are planned work.

## v0.1 · Existing baseline

The previous parser phase is complete. Four Mermaid parsers emit IGM 1.1 through [ParseResult](src/parser-types.ts). The [corpus](src/corpus/README.md) documents 111 self-authored examples. The browser supports search, directional tracing, PNG export, parse warnings and compressed URL fragments.

Flowchart tracing now uses the headless core. Other diagram types retain Cytoscape traversal. Task 3.1 added a structural comparison engine. Task 3.2 added two-source comparison and independent path analysis. Task 2.1 now handles frontmatter before dispatch. Task 2.2 added explicit sharing and an offline Chromium check. Apache-2.0 is selected. The [demo](https://izavdev.github.io/flowlens/) and standalone v0.5.0 are public.

## v0.2 · Public release

### 2.1 · Correct dispatch first

- [x] Extract parseSource from [main.ts](src/main.ts) into a DOM-free module. Use [parseFrontmatter](src/frontmatter.ts) to find the end of leading YAML, then skip blank lines and Mermaid comments for detection. Pass the complete original string to the chosen parser so titles, warnings and source references retain their original positions.
- [x] Register dispatch tests in npm test. Cover all four families with and without YAML and comments, CRLF, blank input, headerless flowcharts and unsupported headers. Keep the existing fallback for headerless input and surface unsupported syntax explicitly.
- [x] Reproduce the lost message below before fixing it. Assert a sequence document, two participants, one message and the original line number (5). Add a malformed statement case to verify warning positions.

```text
---
title: Test
---
sequenceDiagram
 A->>B: hello
```

### 2.2 · Local editing and explicit sharing

- [x] Replace automatic syncHash on input with an explicit share action. Reuse [url-hash.ts](src/url-hash.ts). Explain before copying that the recipient can recover the full source. Compression provides no confidentiality.
- [x] Keep old links readable. After loading a fragment, remove it from the current address with replaceState. Allow editing without rewriting the URL. Handle invalid fragments and clipboard failure visibly. Explain that local edits disappear on reload unless saved or shared.
- [x] Bundle redistributable fonts with notices or use system fonts. Remove remote font links and preconnects. Check the built artifact in a clean browser with networking disabled after download.
- [x] Add a browser smoke test for paste → search → trace → reset → export. Verify that edits leave the URL clean, a shared link round-trips, and opening the local artifact makes zero network requests.

### 2.3 · Publish a reproducible project

- [x] Ship a Checkout → Orders → Queue example and a short walkthrough. Document supported syntax, warning behavior, local startup, build, sharing and limitations in README.
- [x] Add CONTRIBUTING, a minimal reproduction template and a starter issue. Ask for sanitized diagrams. Document how to add fixtures and review golden changes.
- [x] Pin a supported Node version and add CI for npm ci, npm test, npm run typecheck, npm run build and the browser smoke test against dist/index.html.
- [x] Select Apache-2.0 and embed the license and runtime notices in the standalone HTML. Check current fixture provenance and review repository history for publication risks.
- [x] **GATE** Publish the reviewed source snapshot for [izavdev/flowlens](https://github.com/izavdev/flowlens). Earlier history includes superseded third-party diagrams. Exclude historical revisions, local configuration, private tooling and deployment notes. Review the final file list and run a dedicated secret scan before publishing.
- [ ] Connect azure-pipelines.yml in Azure DevOps and verify the first hosted run. Ask an outside developer to trace their own diagram from the README alone.
- [x] Publish the repository through 3.1 after a Gitleaks scan of both public commits.
- [x] Prepare v0.4.0 [notes](docs/releases/v0.4.0.md) and a [verified standalone build](docs/release.md) with a SHA-256 checksum.
- [x] Publish a static demo, tagged release and downloadable standalone HTML from the verified build.

**Exit** — An outside developer can start from README and trace their own diagram without help. The dispatch regression and sharing tests pass. The downloaded viewer works offline. No account or license key is part of the local workflow.

## v0.3 · Compare Mermaid flowcharts

Depends on 2.1 for reliable input diagnostics. Scope is two flowcharts in one browser session. Defer workspace identity and other diagram kinds. Sequence order and branch semantics require separate analysis.

### 3.1 · Pure structural comparison

- [x] Implement a DOM-free comparison over two GraphDocuments using GraphDiff. Validate schema compatibility, flow kind and matching identity strategies. Show unsupported pairs explicitly. Keep warnings and ambiguity diagnostics alongside the result.
- [x] Match nodes by stable source ID. Compare label, kind and parent. A label edit preserves identity. Treat a changed ID as removal plus addition unless a future explicit mapping exists. Ignore source positions, layout, generator timestamps and extension keys by default.
- [x] Group directed edges by ordered endpoints. Match identical semantic signatures (kind and label) as a multiset before pairing a single residual edge on each side as modified. Preserve multiplicity. Ordinal IDs alone cannot establish identity across revisions. Report ambiguous residual groups without guessing pairings.
- [x] Test identity mismatch, insertion, deletion, reversal, relabeling, reparenting, duplicate edges, parallel-edge reorder and whitespace-only edits. Verify deterministic output without mutating either input.

### 3.2 · Explain path changes

- [x] Build adjacency from graph edges only. Exclude visual helpers and containment. For a selected node present in both versions, run cycle-safe breadth-first search on each graph, optionally reversing direction. Exclude the start node. Save predecessor maps for deterministic shortest witness paths.
- [x] Show newly reachable nodes (after minus before) and lost nodes (before minus after). Reconstruct new paths on the right and lost paths on the left. For added or deleted start nodes show the available side only. Describe graph reachability without inferring runtime behavior.
- [x] Render two source panes, one stable union layout and an accessible change list with text markers. Keep added and removed edges visually distinct. Never traverse the union graph. If parsing skipped statements, mark the comparison incomplete and link to the affected lines.

| Fixture | Expected result |
| --- | --- |
| Checkout → Orders → Queue, then add Queue → Billing | One added edge and a new path from Checkout to Billing |
| A → B → D and A → C → D, then remove B → D | D remains reachable from A |
| Before A → B, after B → C | No A → C path in either version |
| A → B → A with a self-loop | Traversal terminates and excludes its start |
| Reorder parallel edges | No semantic change |
| Unsupported statement in one input | Visible incomplete result even if the parsed graphs match |

**Exit** — Run the matrix as automated tests plus a browser comparison of the Checkout example. A reviewer can inspect the exact path behind a change.

**GATE** Invite five developers with their own diagrams. Compare answer accuracy and time against text diff on comparable tasks. If at least two return for another change, prototype PR automation after the core milestone. If exploration dominates, prioritize multi-document navigation. Record participants who had no second task separately.

## v0.4 · Prove the importer boundary

Build on the tested algorithms from 3.1–3.2. Deliver a working JSON example before adding another language.

- [x] **4.1 Core** — Expose parsing, graph validation, traversal and comparison without browser or Cytoscape imports. Route flowchart tracing through the same traversal used by comparison. Preserve sequence-specific drawing and regression-test the existing four viewers. Test core imports under Node.
- [x] **4.2 Importers** — Document format ID, input selection, stable identity, source references, warnings and fatal validation errors. Adapt existing Mermaid dispatch. Keep detection and format-specific parsing outside analysis and rendering.
- [x] **4.3 JSON** — Prepare a versioned JSON Schema, minimal document and round-trip example. Validate untrusted input before rendering. Reject duplicate IDs, dangling endpoints and invalid parent cycles. Normalize missing diagramKind to flow for IGM 1.0 only. Preserve unknown extension data and reject unsupported major versions with actionable errors.
- [x] **GATE** Review public schema and migration fixtures before publishing. Keep experimental fields in ext. Bump the schema minor version for additions and major version for breaking changes.
- [x] **4.4 DOT** — Start with digraph, explicit and implicit nodes, quoted IDs, directed edges and simple labels. Warn on unsupported constructs such as subgraphs and ports. Never silently flatten unsupported semantics.
- [x] **4.5 Contributor path** — Ship equivalent Mermaid, JSON and DOT fixtures with explicit IDs. Document how to register an importer and provide a starter issue with expected output.

**Exit** — Equivalent fixtures yield the same normalized node IDs, directed connections and reachable sets in both directions. A contributor can register an importer without editing traversal, comparison or the viewer. Run `npm run test:parity` to verify all three built-in formats and the isolated [example importer](examples/links-importer.ts). See the [starter issue](docs/first-issue.md).

## v0.5 · Graph Analysis & Navigation

The main task is to follow a path, narrow a large graph to the relevant neighborhood and inspect cycles and reachability. Analyze validated flow documents from Mermaid, directed DOT and IGM JSON. Keep the existing sequence, state and class viewers intact. External user research remains open.

### 5.1 · Graph Analysis Core

- [x] Expose a DOM-free [index](src/graph-index.ts) and [analysis functions](src/graph-analysis.ts) through src/core.ts. Build from semantic nodes and edges. Exclude containers and their incident edges. Preserve parallel edge IDs. Reuse a snapshot for selection changes and replace it after edits.
- [x] Share deterministic BFS between trace, comparison and point-to-point queries. Support direction, an inclusive hop limit and allowed edge kinds. Sort outgoing choices by destination ID then edge ID. A route to self has zero hops. Distinguish unknown endpoints from unreachable targets.
- [x] Compute weak components, isolates and directed cyclic groups with iterative traversal. Undirected links work both ways for navigation and weak connectivity. Only directed arcs count for cycle detection. Count a directed self-loop as one cyclic group.
- [x] Split direct and indirect reachability by shortest distance. Deduplicate parallel neighbors, exclude the selected node and divide by the number of other semantic nodes. Return zero for a singleton.
- [x] Keep original document-based APIs working. The viewer indexes the active flow graph lazily. Comparison indexes each revision separately and never traverses its display union.

**Checks** — Run `npm run test:analysis`, `npm test`, `npm run typecheck`, `npm run build` and `npm run test:browser`. Cover all three built-in formats, input immutability, depth zero, filters, cycles, self-loops, disconnected components, parallel edges, all 512 three-node directed graphs and a 12,000-node chain. The chain verifies stack safety only.

### 5.2 · Path Finder

- [x] Add searchable From and To controls with stable IDs, swap and reset. Use `shortestPath(index, from, to)`. Highlight the exact returned edge IDs, display hops and copy the labeled path with a manual fallback.
- [x] Distinguish missing endpoints, unreachable destinations and a zero-hop route. Clear stale paths after an edit and explain active filters. Keep selection keyboard-accessible.
- [x] After the shortest-path workflow works, offer up to three additional loopless routes with a search budget and explicit truncation. Avoid exhaustive enumeration.

**Exit** — Checkout → Audit highlights two hops on the parity graph. Checkout → Archive reports no route. The user can recover by changing endpoints.

### 5.3 · Focus Mode

- [x] Bind direction, edge-kind allowlist and depth to `traceFlow`. Depth 0 selects the root. Empty kind selection includes no edges. Retain parallel and back edges inside each selected neighborhood.
- [x] Hide unrelated elements while retaining needed ancestors. Reset restores the complete drawing, positions and viewport. Preserve the source. Keep an incomplete-input indication visible.

**Exit** — From Checkout, one downstream hop reaches Orders. A second adds Queue and Audit. A reset restores Archive.

### 5.4 · Collapse and expand

- [x] Store collapsed container IDs in view state. Project edges onto visible ancestors and retain a mapping to member IDs, direction and counts. Keep synthetic elements out of IGM, comparison, JSON and analysis.
- [x] Test nested groups, boundary edges in both directions and path highlighting through a collapsed group. Expand restores selection and positions.

### 5.5 · Cycle Detection

- [x] List directed strongly connected components containing a cycle. Show member IDs and reconstruct one real closed route per group using original edge IDs. Highlight that route on selection. Label groups separately from cycle counts.
- [x] Test overlapping cycles, self-loops, acyclic graphs and an undirected-only pair. The parity graph has one cyclic group containing Billing, Orders and Queue.

### 5.6 · Graph Insights

- [x] Use `graphInsights` for counts, weak components, isolates and cyclic groups. Add degree rankings with deterministic ties and explicit parallel-edge counting. Use topological dynamic programming for longest path only on directed acyclic graphs.
- [x] Provide links from the panel to affected nodes. Identify whether metrics refer to the full document or a filtered view. The parity fixture has six nodes, six edges, two weak components and one isolate.

### 5.7 · Impact Analysis

- [x] Show upstream and downstream summaries separately with direct and indirect lists, a fraction and a shortest witness for each destination. State the denominator and avoid inferring runtime failures. Defer removal simulation.
- [x] Check Queue downstream on the parity graph. Audit and Billing are direct, Orders is indirect and the total is 3 of 5 (60%). Never count the starting node via a cycle.

### 5.8 · Interaction and performance

- [x] Check keyboard navigation, focus order, reduced motion, contrast, small screens and warning recovery. Exercise mode changes and edits while filters are active.
- [x] Measure import, indexing, repeated queries, layout and paint separately on documented sparse, dense and cyclic samples. Record device, graph sizes and baseline before setting budgets. Verify that switching selection does not rebuild the index.

[Baseline measurements and interaction checks](docs/performance.md) · Run `npm run benchmark` with Playwright Chromium or set `PLAYWRIGHT_CHANNEL=chrome`.

### 5.9 · Release v0.5.0

- [x] Update the built-in example, README, screenshots and [release notes](docs/releases/v0.5.0.md). Verify local packaging, offline use and IGM 1.1 round-trip.
- [ ] Record how often a newcomer found a route and explained a cycle without help. Track repeat use separately from downloads.
- [x] Publish v0.5.0 and verify the downloaded HTML and hosted demo against the tested artifact.

## v0.6 · Workspace & Entity Lens

A developer can find one service in several diagrams, decide which occurrences refer to it and return to the source of each claim. Keep single-file use, comparison, offline HTML and IGM 1.1 compatible. No mandatory account or network access. Ship in the order below. Match review precedes persistent entity links.

### 6.1 · Workspace Core

- [x] Export the DOM-free [Workspace](src/workspace.ts) through src/core.ts. The caller supplies a project ID and name. Allocate document IDs within the workspace using a monotonic counter. Names can repeat. Deleting or renaming a document never reassigns its ID.
- [x] Keep source, name and optional format override separate from derived import results. Auto-detect Mermaid, directed DOT and IGM JSON independently. Refresh source locations on rename. Keep a failed draft and its diagnostics without exposing stale graph data or invalidating other entries.
- [x] Snapshot version 1.0 contains ordered inputs and the next document number. Keep this model independent of IGM 1.1. No browser storage or restore API in this step.

**Exit** — Run `npm run test:workspace` and `npm run typecheck`. Cover duplicate names, mixed formats, warnings, failed and repaired drafts, stable identity, deletion and unchanged entry reuse.

### 6.2 · Multi-document UI

- [x] Connect Workspace to a file list, tabs, multi-file drop and create, rename, close and delete actions. Closing a tab keeps the document. Make deletion recoverable or confirm it.
- [x] Key selection, drafts, positions and camera by document ID. Cancel stale debounces on tab changes. Keep Compare inputs explicit and Share scoped to one source.

**Exit** — Switch rapidly between two same-named files and an invalid draft. Verify edits, errors and camera state stay in the correct tab. Run the [offline workspace tests](tests/workspace.mjs) via `npm run test:browser` after building.

### 6.3 · Workspace Persistence

- [x] Validate versioned `.flowlens.json` snapshots before replacement. Reject duplicate IDs, invalid counters and unsupported versions without changing the open project. Rebuild derived results. Keep the [1.0 fixture](tests/fixtures/workspace-1.0.flowlens.json) as the baseline for future migrations.
- [x] Add IndexedDB autosave, local session restore, export and clear actions. Explain local retention, handle quota failures and keep manual export available. Update privacy copy before enabling storage.

**Exit** — Round-trip mixed documents, invalid drafts and gaps in IDs. Preserve order and allocate a fresh ID after restore. Reopen offline without leaking other documents into share links. [Session tests](tests/persistence.mjs) cover cancellation, conflicts, unavailable storage, quota failure and clearing.

### 6.4 · Entity Index

- [x] Index occurrences by workspace, document and local element ID. Include type, label, known source location and diagram kind. Rebuild only affected entries on edit or deletion.
- [x] Cover flow nodes, sequence participants, classes and state diagrams. Keep warnings visible. Never infer identity from equal IDs or labels across files.

The [index](src/entity-index.ts) caches each current workspace entry independently. The [panel](src/entity-panel.ts) lists closed tabs too. Show imported IGM locations as provenance and avoid selecting unrelated JSON lines. Run `npm run test:workspace` and the browser suite.

**Exit** — Two unrelated nodes called Orders stay distinct. A broken edit removes stale occurrences and recovery restores them.

### 6.5 · Entity Matching

- [x] Suggest candidates using IDs, normalized names and explicit aliases. Show evidence and support confirm, reject, split and undo. Flag unresolved references after source changes.
- [x] Review the interaction on the repository Checkout and Orders diagrams before enabling persistence. Verify the [Workspace 1.1 fixture](tests/fixtures/workspace-1.1.flowlens.json), rejected pairs, aliases and confirmed links across reloads. External usability feedback remains open.

**Exit** — Confirm OrderService and order-service, reject an unrelated Orders API and reopen. Only the confirmed pair shares an entity.

### 6.6 · Entity Lens

- [x] Show appearances by document, directional neighbors and source evidence. Distinguish repeated appearances from distinct neighbors. Include class members and sequence interactions when available.
- [x] Bind a lifecycle explicitly. Provide source jumps and a document fallback for missing line numbers.

**Exit** — Use the [Workspace 1.2 fixture](tests/fixtures/workspace-1.2.flowlens.json) and [browser tests](tests/lens.mjs). From one service open its sequence message, class and explicitly linked lifecycle. A rejected match contributes no evidence.

### 6.7 · Global Search

- [x] Add Cmd/Ctrl+K for documents, entities and aliases. Filter by type and file. Support keyboard selection and Escape with focus restoration.

**Exit** — An alias opens the intended occurrence and preserves unsaved drafts. Same-name candidates show their document context. See [search tests](src/global-search.test.ts) and [keyboard navigation checks](tests/global-search.mjs).

### 6.8 · Cross-document Navigation

- [x] Jump between confirmed occurrences and source locations. Store back and forward history using stable IDs and viewport state. Handle renamed or missing destinations.

**Exit** — Navigate architecture → sequence → state and back without losing selection or opening an unrelated match. See [browser checks](tests/global-search.mjs) for camera, source selection, rename and deletion.

### 6.9 · Workspace Insights

- [x] Count documents by format, confirmed entities, single-document appearances, unresolved candidates and import failures. Link counts to their evidence and explain incomplete coverage.

**Exit** — Verify counts against a [hand-checked fixture](src/workspace-insights.test.ts) before and after a rejected match, broken edit and document deletion. [Browser checks](tests/workspace-insights.mjs) cover source jumps and failure evidence.

### 6.10 · UX, performance and release

- [x] Test keyboard access, narrow screens, offline recovery, migration and large multi-file projects. Measure changed-document updates separately from initial indexing. Recheck v0.5 exploration and comparison.
- [x] Prepare the [local demo, screenshots and candidate notes](docs/releases/v0.6.0.md).
- [ ] Ask a developer to find a service, reject a false match and return to the right line without help. Record mistakes and repeat use separately. Follow the [release checklist](docs/release.md).

**Scope** — Cross-document path finding, impact propagation and drift detection remain follow-ups. Manually verify a cross-document route before enabling propagation. Incomplete inputs cannot establish drift.

## v0.7 · CLI and GitHub Actions

**Goal** — Review a diagram change locally and in a pull request using the same core and evidence. The offline viewer remains standalone. Start with one explicit file or before/after pair. Keep workspace traversal, automatic drift inference and code extraction outside this release.

### 7.1 · FlowLens Core

- [x] Build a standalone ES module from the existing DOM-free TypeScript entry point. Share source comparison with the viewer. Expose analysis and review data without generated timestamps. Keep file access, rendering and process exit codes outside the core.

**Exit** — Run `npm run test:core` and `npm run typecheck`. [Bundle tests](tests/core-bundle.mjs) exercise the built module in Node, equivalent Mermaid, DOT and IGM fixtures, repeatable results, empty inputs, two failed imports and incompatible diagrams. Recheck the browser comparison suite.

### 7.2 · Analyze CLI

- [x] Add a Node executable with help, version and `flowlens analyze <file|->`. Read UTF-8 files or stdin, allow explicit format selection, use analyzeSource and separate stdout from diagnostics.

**Exit** — Run `npm run test:cli` to [spawn the standalone executable](tests/cli.mjs) from a temporary directory. File and stdin produce equivalent metrics. Missing, malformed and empty inputs return actionable errors. Exit codes are 0 for success (including partial results with warnings) and 2 for invocation or input errors. Reserve 1 for policy violations in 7.5.

### 7.3 · Diff CLI

- [x] Add `flowlens diff <before> <after>` over reviewChanges. Preserve side-specific warnings, ambiguous edges and source lines. Show added, removed and modified nodes and edges. Reuse reachability queries for explicitly selected endpoints.

**Exit** — Verify identical inputs, a removed route, parallel edges and incompatible diagrams in the [CLI](tests/cli.mjs) and [viewer](tests/browser.mjs). Use `--from` and `--to` for a route check. A failed comparison cannot produce a clean verdict.

### 7.4 · Portable reports

- [x] Define a [versioned JSON report](schemas/report-1.0.schema.json) independent of IGM. Render text and Markdown from the same data. Use stable ordering, relative paths, escaped labels and explicit incomplete coverage.

**Exit** — Run `npm run test:cli` to [compare snapshots](tests/cli.mjs) across repeated runs in different directories. Validate JSON against its schema and check Markdown containing pipes, HTML, mentions and code fences.

### 7.5 · Review rules

- [x] Define [declarative configuration](schemas/rules-1.0.schema.json) for new cycles and required routes. Validate unknown keys. Report severity and supporting nodes or paths. Keep defaults advisory.

**Exit** — Distinguish an existing cycle from a new one. Missing endpoints and incomplete inputs produce explicit diagnostics. Only an enabled blocking rule can return policy failure. Run `npm run test:cli` for [exit codes, evidence and report validation](tests/cli.mjs).

### 7.6 · GitHub Action

- [x] Package the CLI for a [read-only workflow](docs/github-action.md). Compare the selected base and head revisions, write a job summary and expose the report. Run trusted tooling with untrusted diagram data and no write credentials.

**Exit** — A [fixture PR](tests/action.mjs) produces the same JSON locally and in CI. Cover missing files, forks and reruns.

- [ ] Verify the first hosted [workflow run](.github/workflows/diagram-review.yml) after the Action lands on the base branch. Confirm the summary and report output for a blocked change and its fix.

### 7.7 · Pull request comments

- [x] Offer [opt-in publishing](docs/github-action.md#optional-pull-request-comment) with minimal permissions. Update one marked comment per review, limit size, escape content and avoid raw sources. Fall back to the job summary when writes are unavailable.

**Exit** — Reruns update the same comment. A read-only fork still gets findings without exposing secrets. See [mock API tests](tests/pr-comment.mjs).

- [ ] Confirm on GitHub after opt-in that two runs update one bot comment and a fork skips publishing.

### 7.8 · CI checks

- [x] Translate rule results into [check status and line annotations](docs/github-action.md#ci-checks-and-line-annotations). Distinguish input errors, warnings and policy failures. Document advisory and blocking workflows.

**Exit** — A protected route removal fails the configured check. Restoring the route passes. Invalid input remains distinguishable from policy failure. Run `npm run test:action` for [local PR fixtures](tests/action.mjs).

- [ ] Confirm the hosted check and line positions on a real PR after 7.8 reaches the base branch.

### 7.9 · Documentation and release

- [x] Prepare the [sample PR](examples/review/README.md), local quickstart, configuration examples, [migration notes](docs/releases/v0.7.0.md) and HTML plus CLI packaging.
- [x] Verify the local build and prepare the [release artifacts](docs/release.md).
- [ ] Complete hosted verification and independent review.

**Exit** — Reproduce the PR report from a clean checkout. Record reviewer feedback and unresolved limitations before publishing.

## After v0.7 · Candidate directions

Provisional sequence: v0.8 MCP, v0.9 source analysis, v1.0 stable API and migration policy. Validate each against real usage before committing to it.

| Signal | First implementation | Acceptance check |
| --- | --- | --- |
| Recurring inconsistencies | Cross-document traversal and fixture-backed drift rules with evidence and severity | A rejected link cannot propagate impact. Incomplete input cannot establish drift |
| Need to check diagrams against code | Roslyn CLI producing IGM with source locations, then explicit mapping to diagrams | A representative solution produces reviewable findings and distinguishes missing coverage from disagreement |
| Repeated copy and paste from an editor | One integration for Obsidian or VS Code | Open the active Mermaid block without manual copying |


Keep PlantUML, Structurizr DSL and a desktop shell in reserve until each has a concrete use case and fixtures. Client-side license activation and premium-only analyzer work are retired from the previous plan.

## Release review

For every release, run the checks above, review fixture changes and document remaining unsupported syntax. Record repeat use, external contributions, examples of adoption, the three most significant friction points and the next decision. Collect feedback through opt-in interviews and issues. Keep the local viewer free of mandatory telemetry.
