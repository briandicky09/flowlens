# FlowLens - Claude Code Handover

You are continuing work on FlowLens, an interactive architecture diagram explorer. Read this file fully before writing code. The three source files referenced below are the current state of the project - treat their embedded design decisions as settled unless a task explicitly revisits them.

## What FlowLens is

FlowLens is a Mermaid-first graph explorer preparing for an open-source release. Developers can search a diagram and trace incoming and outgoing paths locally. Explicit sharing and offline exploration are implemented for v0.2. Flowchart comparison, IGM JSON and directed DOT import are available in the working tree.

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

Split-pane editor + Cytoscape canvas, debounced live re-parse, click-to-trace with upstream/both/downstream modes, dimmed non-traced elements, hover shows source line in status bar, warnings chip with expandable panel, dagre layered layout honoring `layoutHints.direction` for flow/state/class (sequence uses a fixed-row preset instead - see `layoutOptions()`), kind-driven styles (decision=diamond, datastore=barrel, async=dashed violet, container=compound, plus the phase 1.6 class/state/sequence styling described above). Editing is in memory. Share generates a link on demand, or only a fragment on file URLs to avoid leaking local paths. Incoming fragments are read on startup and removed from the address bar. See `src/sharing.ts`.

**Visually QA'd in a headless browser this session** (Playwright). Two real bugs were caught and fixed in `cytoscape-setup.ts`/`style.css`: Cytoscape ignores the alpha channel embedded in an `rgba()` background-color (container tint and trace highlight both rendered opaque white/amber instead of translucent - fixed via separate `background-opacity`), and the header had no mobile wrapping below 720px (downstream/fit controls got clipped - fixed with `flex-wrap` in the existing media query). Long-label wrapping, dagre spacing, and trace contrast all check out on both a small and a denser sample diagram.

### Design language (keep it)

Blueprint aesthetic: indigo ink background (#10141F), dot-grid drafting canvas, IBM Plex Mono + Space Grotesk, and ONE bold element - the amber (#FFB454) trace glow. Datastores teal (#4FB8A8), async violet (#8B7EC8). Restraint everywhere else. CSS custom properties are defined in :root.

## Conventions

- TypeScript strict mode, ES2022, no runtime dependencies in parser/model code
- Tests: plain node:assert + tsx, one test file per module, keep the repo framework-free until there's a reason not to
- Never introduce server-side logic. Keep source in memory and share only on explicit request.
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

The [technical roadmap](flowlens-roadmap.md) defines release order, decisions and acceptance tests. The previous multi-grammar parser phase is the v0.1 baseline. Workspace, Entity Lens, CI integrations and Roslyn are follow-up tracks selected by observed use.

## Suggested next session

4.1 is implemented. The browser imports the graph API from src/core.ts. The flowchart viewer and comparison use the same directional traversal. Sequence, state and class retain viewer-specific tracing. The Node suite exercises the entry point and structural validation, and tsconfig.core.json checks the dependency tree without DOM libraries.

4.2 adds the [importer contract](docs/importers.md). The viewer and comparison call importGraph. 4.3 implements [IGM JSON](docs/igm-json.md), including the offline schema, migration fixture, comparison and file controls. 4.4 adds [directed DOT](docs/importers.md#directed-dot) through the same registry. 4.5 adds [shared parity fixtures](docs/importers.md#check-equivalent-inputs), a test-only LINKS importer and a [starter issue](docs/first-issue.md). The v0.4 technical checks are complete. Outstanding user research and distribution checks remain in the roadmap.

[GitHub](https://github.com/izavdev/flowlens) contains a public SHA-256 snapshot through 4.5. The original Azure history uses SHA-1. Publish reviewed changes on top of the public branch without importing private history.

The v0.4.0 candidate uses the [release checklist](docs/release.md) and [release notes](docs/releases/v0.4.0.md). Package versions feed the UI and first-party generators. The graph schema stays at 1.1. The release command never tags or publishes.

## Verification commands

```bash
npm test              # parser, corpus and viewer helper suites

npm run typecheck     # tsc --strict --noEmit across src/
npm run build         # emits dist/index.html (single file, vite-plugin-singlefile)
npx playwright install chromium   # once, or use installed Chrome as below
npm run test:browser             # exercises the built HTML offline
# Alternative with Google Chrome installed
PLAYWRIGHT_CHANNEL=chrome npm run test:browser
```
