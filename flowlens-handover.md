# FlowLens - Claude Code Handover

You are continuing work on FlowLens, an interactive architecture diagram explorer. Read this file fully before writing code. The three source files referenced below are the current state of the project - treat their embedded design decisions as settled unless a task explicitly revisits them.

## What FlowLens is

FlowLens is an open-source, Mermaid-first graph explorer. Developers can search a diagram and trace incoming and outgoing paths locally. Explicit sharing and offline exploration are implemented for v0.2. Flowchart comparison, IGM JSON and directed DOT import are available in the working tree.

## Architecture: the one rule that matters

```
parser(s)  -->  Intermediate Graph Model (IGM)  -->  viewer / diff engine
```

The IGM (graph-model.ts) is a versioned contract. Producers know nothing about rendering; consumers know nothing about source syntax. New producers such as a Roslyn analyzer plug into this boundary. Do not let rendering concerns leak into the parser or parsing concerns leak into the viewer.

### Settled design decisions (do not relitigate casually)

1. **Identity is sacred.** Node IDs use `identityStrategy: "source-id"` (explicit IDs from source). Edge IDs are `${source}->${target}#${ordinal}` - the label is deliberately NOT part of edge identity, so a label rename diffs as "modified", not "removed + added". Diffing correctness depends entirely on ID stability.
2. **Semantics, not visuals.** Node/edge `kind` is meaning ("decision", "datastore", "async"), never shape ("rhombus", "dashed"). The viewer maps kinds to visuals via its stylesheet. Kinds are open string enums; consumers must tolerate unknown kinds and fall back to defaults.
3. **Warnings, never errors.** The parser skips unparseable lines with a `ParseWarning` (line + message) and keeps going. Users paste broken diagrams constantly; a partial render beats an exception.
4. **Custom parser, not Mermaid's.** Mermaid's jison parser drags in DOM deps, has undocumented internals, and loses line numbers. `sourceRef` (file + line) powers hover-to-source now and file navigation in the macOS app later. Keep the parser zero-dependency.
5. **Forward compatibility.** Consumers ignore unknown fields. All experiments go in namespaced `ext` bags ("roslyn.assembly", "viewer.pinnedPosition"). Additive schema changes bump minor version.

## Current state

Real Vite + TypeScript project now (the assembly-hack `flowlens.html` is gone, preserved only in git history at `38db0aa`):

| File | Status |
|---|---|
| `src/graph-model.ts` | IGM v1.1 schema: GraphDocument, GraphNode, GraphEdge, SourceRef, ExtBag, DiagramKind, plus GraphDiff/DiffEntry (see src/graph-diff.ts for the flowchart engine). 1.1 added `meta.diagramKind`/`meta.entityBinding`, sequence/state/class NodeKind+EdgeKind values, and the reserved `ext` vocabulary (`seq.order`, `seq.fragment`, `class.members`) - see the migration note in the file header |
| `src/parser-types.ts` | Shared `ParseResult`/`ParseWarning` used by all four parsers |
| `src/frontmatter.ts` | Shared YAML frontmatter (`--- ... ---`) stripper, feeds `title:` to state-parser's entityBinding. 5 tests |
| `src/mermaid-parser.ts` | Mermaid flowchart -> IGM. Zero deps, strict-mode clean. Supports: header/direction, all common shapes, edge styles (--> --- -.-> ==>) with pipe and inline labels, chains, & fan-out/in, nested subgraphs -> compound containers, comments, semicolons, quoted labels, shape-upgrade semantics, frontmatter, the newer `id@{shape:x, label:"y"}` syntax (label only, shape name discarded - see corpus/README.md). 17 tests |
| `src/sequence-parser.ts` | Mermaid sequenceDiagram -> IGM. participant/actor + `as` aliasing + implicit declaration, all arrow families (message/return by solid-vs-dashed), activation stripped, loop/alt/opt/par/critical/break/rect fragments -> `ext["seq.fragment"]` (never containers), `seq.order`, box/end, create/destroy. 25 tests |
| `src/state-parser.ts` | Mermaid stateDiagram/-v2 -> IGM. state decls + `as` aliasing, composite states -> compound containers, `[*]` -> scoped start/end pseudostates, choice/fork/join tagged, classDef/`:::style`/accTitle skipped, colon-form descriptions, `title`/frontmatter -> best-effort entityBinding. 27 tests |
| `src/class-parser.ts` | Mermaid classDiagram/-v2 -> IGM. class decls (body, colon-form, bracket-label) with `ext["class.members"]`, `<<interface>>`/other stereotypes, `namespace{}` containers (nestable), marker-position relationship classifier (handles both `<|--` and `--|>` forms) with a fixed child->parent flip for inheritance/realization only. 30 tests |
| `src/corpus/` + `src/corpus.test.ts` | 111 self-authored diagrams (30 flow, 27 sequence, 24 state, 30 class), golden-JSON pinned. `npx tsx src/corpus.test.ts --update` regenerates after an intentional change. See `src/corpus/README.md` for provenance and documented gaps. 79 tests |
| `src/url-hash.ts` | lz-string encode/decode for the shareable URL hash, 6 tests in `src/url-hash.test.ts` |
| `src/cytoscape-setup.ts` | IGM -> Cytoscape elements, diagramKind-aware `layoutOptions()` (dagre for flow/state/class, fixed-row preset for sequence), the stylesheet (kind-driven visuals: class relationship arrowheads, state start/end pseudostate glyphs, sequence per-edge fan-out curves). 5 tests for the pure position/label/curve logic in `cytoscape-setup.test.ts` |
| `src/main.ts` | DOM wiring, render/trace loop, sharing and validated import through the core |
| `src/export.ts` | PNG export: `timestampedFilename`, `downloadDataUrl`, `exportPng`. 3 passing tests in `src/export.test.ts` |
| `src/style.css` | Blueprint theme, extracted from the old inline `<style>` block |
| `index.html` | Vite entry point |

Run `npm install` once, then `npm run dev` (dev server) or `npm run build` (emits single-file `dist/index.html` via vite-plugin-singlefile - verified: no external `<script src>`, system fonts only).

### The viewer

Split-pane editor + Cytoscape canvas, debounced live re-parse, click-to-trace with upstream/both/downstream modes, dimmed non-traced elements, hover shows source line in status bar, warnings chip with expandable panel, dagre layered layout honoring `layoutHints.direction` for flow/state/class (sequence uses a fixed-row preset instead - see `layoutOptions()`), kind-driven styles (decision=diamond, datastore=barrel, async=dashed violet, container=compound, plus the phase 1.6 class/state/sequence styling described above). Workspace drafts autosave locally in IndexedDB. Shared fragments use temporary isolated workspaces. Share generates a link on demand, or only a fragment on file URLs to avoid leaking local paths. Incoming fragments are read on startup and removed from the address bar. See `src/sharing.ts`.

**Visually QA'd in a headless browser this session** (Playwright). Two real bugs were caught and fixed in `cytoscape-setup.ts`/`style.css`: Cytoscape ignores the alpha channel embedded in an `rgba()` background-color (container tint and trace highlight both rendered opaque white/amber instead of translucent - fixed via separate `background-opacity`), and the header had no mobile wrapping below 720px (downstream/fit controls got clipped - fixed with `flex-wrap` in the existing media query). Long-label wrapping, dagre spacing, and trace contrast all check out on both a small and a denser sample diagram.

### Design language (keep it)

Blueprint aesthetic: indigo ink background (#10141F), dot-grid drafting canvas, IBM Plex Mono + Space Grotesk, and ONE bold element - the amber (#FFB454) trace glow. Datastores teal (#4FB8A8), async violet (#8B7EC8). Restraint everywhere else. CSS custom properties are defined in :root.

## Conventions

- TypeScript strict mode, ES2022, no runtime dependencies in parser/model code
- Tests: plain node:assert + tsx, one test file per module, keep the repo framework-free until there's a reason not to
- Never introduce server-side logic. Keep source local and share only on explicit request.
- Formatting: no em dashes in any user-facing copy or docs, use "-" instead

## Known parser gaps (deferred, in priority order)

1. `<-->` bidirectional edges (flow) - currently treated as plain directed
2. HTML entities / `<br/>` in labels - passed through raw
3. Multi-line node definitions
4. Mermaid `direction` statements inside subgraphs - skipped
5. PlantUML import - deliberately deferred, messiest grammar
6. Flow: shape *names* in `id@{shape:x}` syntax are discarded (label only) - see `src/corpus/README.md`
7. Sequence: participant type metadata (`@{"type":"database"}`), `link`/`links`, `()` create/destroy arrow shorthand
8. Class: multiplicities, generics (`~T~`), backtick-quoted names, lollipop interface notation

## Roadmap

The [technical roadmap](flowlens-roadmap.md) defines release order, decisions and acceptance tests. The previous multi-grammar parser phase is the v0.1 baseline. v0.7 focuses on local CLI review and GitHub Actions. Roslyn remains a future track.

## Suggested next session

Global Search opens a fresh workspaceSearch snapshot per invocation. Search and Entity Lens share visit in workspace-ui.ts. Navigation keeps up to 50 visits in memory by document ID and resets on workspace replacement. Entities → Workspace Insights calculates coverage on demand and refreshes after matching decisions. The v0.6 developer exercise with examples/service-review.flowlens.json remains open.

Run `npm run demo:review` for the local PR fixture. Hosted PR verification and independent feedback remain open. The review step exposes status and emits up to ten annotations. Verify on a real PR with the Action on the base branch. The example workflow has a separate comment job gated by FLOWLENS_PR_COMMENTS. Keep it opt-in and run `npm run test:action` for the fork fixture and mock comment API. Verify hosted runs separately. Run `npm run test:cli` to build and test the Node 24 executable. Build after the viewer, which clears dist. Use trusted tooling and a base-revision rules file for PR checks. Preserve the report on exit 1. Exit 2 produces diagnostics only. Check policy.inconclusive separately. With --rules, the CLI emits report 1.1 and references definitions in the 1.0 schema. Without rules, output remains 1.0. See [rules](src/review-rules.ts) and [example](examples/review-rules.json).

Use workspace.entities.get, forDocument and all. Occurrence keys contain workspaceId, documentId and elementId. Use workspace.matching.members(item) for confirmed groups. Aliases and candidates do not establish identity. Inactive decisions require review. [Workspace.restore](src/workspace.ts) rebuilds validated inputs, [session.ts](src/session.ts) stores tab order, active ID and After drafts with optimistic revision checks. Workspace 1.2 adds explicit lifecycle bindings. Without bindings export 1.1 for matching decisions or 1.0 otherwise. Reuse entityLens and the source navigation callback in workspace-ui.ts. Preserve the fixture and isolated Share behavior. Newcomer feedback on v0.5 remains open.

See the [performance baseline](docs/performance.md) for benchmark conditions. Path Finder uses the full graph. Focus Mode restores the original positions and viewport on exit. Cycle Detection highlights one directed route per group via cycleExamples. Graph Insights uses graphInsights, degreeRanking and longestDagPath on the full active index. Its subset selector only filters the table. Impact Analysis keeps one BFS tree per direction and reconstructs individual routes on demand. Task 5.1 exposes indexGraph, walk, shortestPath, graphInsights, impact and cyclicGroups via src/core.ts. Reuse the active flow index. Use separate snapshots in comparison and keep the display union out of traversal. See src/graph-analysis.test.ts for expected paths and edge cases.

[v0.7.0](https://github.com/izavdev/flowlens/releases/tag/v0.7.0) and the [demo](https://izavdev.github.io/flowlens/) are public. Keep IGM at 1.1. The public Git repository uses SHA-256, the original Azure checkout SHA-1. Transfer reviewed changes without private history.

## Verification commands

```bash
npm run test:workspace
npm run test:analysis # focused headless analysis checks
npm test              # parser, corpus and viewer helper suites

npm run typecheck     # tsc --strict --noEmit across src/
npm run build         # emits dist/index.html (single file, vite-plugin-singlefile)
npx playwright install chromium   # once, or use installed Chrome as below
npm run test:browser             # exercises the built HTML offline
# Alternative with Google Chrome installed
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```
