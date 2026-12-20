# FlowLens technical roadmap

FlowLens is a Mermaid-first, open-source graph explorer. A developer should be able to paste a diagram, select a node and explain a path. The next question is which paths changed between two versions.

This file defines implementation order and release criteria. See [handover](flowlens-handover.md) for implementation notes. Release numbers describe the application. The [Intermediate Graph Model (IGM)](src/graph-model.ts) has its own version.

| Milestone | Indicative window | User-visible outcome |
| --- | --- | --- |
| v0.1 | Existing baseline | Explore a single Mermaid diagram |
| v0.2 | Weeks 1–3 | Run the open-source explorer locally and share a diagram intentionally |
| v0.3 | Weeks 4–7 | Compare two Mermaid flowcharts and explain changes in reachability |
| v0.4 | Weeks 8–12 | Explore equivalent graphs from Mermaid, IGM JSON and directed DOT |

Weeks start when implementation begins. If capacity is tight, defer DOT first. Keep the importer contract and JSON examples usable independently. A **GATE** records a decision for the maintainer. Unchecked items are planned work.

## v0.1 · Existing baseline

The previous parser phase is complete. Four Mermaid parsers emit IGM 1.1 through [ParseResult](src/parser-types.ts). The [corpus](src/corpus/README.md) documents 111 self-authored examples. The browser supports search, directional tracing, PNG export, parse warnings and compressed URL fragments.

Flowchart tracing now uses the headless core. Other diagram types retain Cytoscape traversal. Task 3.1 added a structural comparison engine. Task 3.2 added two-source comparison and independent path analysis. Task 2.1 now handles frontmatter before dispatch. Task 2.2 added explicit sharing and an offline Chromium check. Apache-2.0 is selected. Public distribution is pending.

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
- [ ] Publish a static demo, tagged release and downloadable standalone HTML from the verified build.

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

## After v0.4 · Choose by observed use

These tracks preserve the useful parts of the former workspace, team and analyzer phases. No fixed release order or paid tier is assumed.

| Signal | First implementation | Acceptance check |
| --- | --- | --- |
| Repeated manual PR reports | Headless CLI over shared core, then GitHub Action | Same deterministic local and CI report with distinct invalid-input diagnostics |
| Same entity across many diagrams | Workspace with stable document IDs, versioned JSON import/export and migration fixtures | Round-trip preserves aliases, rejected matches and source locations |
| Frequent cross-document navigation | Entity index, then Entity Lens with jump-to-source and explicit state binding | Only confirmed links join documents. Identical display names remain separate by default |
| Recurring inconsistencies | Cross-document traversal and fixture-backed drift rules with evidence and severity | A rejected link cannot propagate impact. Incomplete input cannot establish drift |
| Need to check diagrams against code | Roslyn CLI producing IGM with source locations, then explicit mapping to diagrams | A representative solution produces reviewable findings and distinguishes missing coverage from disagreement |
| Repeated copy and paste from an editor | One integration for Obsidian or VS Code | Open the active Mermaid block without manual copying |

**GATE** Review candidate matching, confirmation and rejection UX before persisting entity links. Test Entity Lens navigation on real diagrams. Review one cross-document path manually and tune rule defaults against false positives before enabling findings. Validate analyzer depth on a representative solution before choosing defaults.

Keep PlantUML, Structurizr DSL, MCP and a desktop shell in reserve until each has a concrete use case and fixtures. Client-side license activation and premium-only analyzer work are retired from the previous plan.

## Release review

For every release, run the checks above, review fixture changes and document remaining unsupported syntax. Record repeat use, external contributions, examples of adoption, the three most significant friction points and the next decision. Collect feedback through opt-in interviews and issues. Keep the local viewer free of mandatory telemetry.
