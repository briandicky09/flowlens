# FlowLens v0.5 preview performance baseline

Run `PLAYWRIGHT_CHANNEL=chrome npm run benchmark` after installing dependencies. Omit the environment variable to use Playwright Chromium. The script builds an instrumented viewer in memory and runs it offline. It leaves the release HTML untouched.

## Reference run

Apple M1 Pro, arm64, Darwin 27.2.0, headless Chrome 159.0.8154.108. Viewport 1280 × 900, canvas 960 × 600, pixel ratio 1. Each entry is a median in milliseconds over five runs after one warm-up per shape. Values below 1 ms are approximate due to timer resolution.

| Mermaid flowchart | Nodes | Edges | Import | Index | 100 selections | Add elements | Layout | Canvas paint |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Sparse | 200 | 199 | 0.70 | 0.20 | 0.30 | 1.70 | 51.60 | 41.70 |
| Dense | 40 | 400 | 0.90 | 0.10 | 0.30 | 1.80 | 76.50 | 19.70 |
| Cyclic | 200 | 299 | 0.80 | 0.20 | 5.20 | 1.70 | 143.40 | 43.50 |

- Sparse uses a binary tree directed away from N0. Dense connects each of 20 sources to all 20 sinks. Cyclic adds edges from 100 leaves of the sparse tree back to N0.
- Import parses and validates Mermaid. Index builds the adjacency lists. Each selection runs upstream and downstream impact analysis on the same index, cycling through sorted node IDs. This excludes DOM updates and route reconstruction.
- Adding elements covers conversion and Cytoscape insertion. Layout includes Dagre and camera fit. Paint measures Cytoscape rendering into a fresh 2D canvas plus a one-pixel readback. It excludes display composition and input latency.
- The script checks actual viewer index construction separately. Selecting Orders, Queue and Checkout, then opening Graph Insights must use one index. Editing the source and selecting another node must build exactly one new index.

Layout and canvas rendering dominate these samples. Compare repeated runs on the same device before setting regression thresholds. These results do not establish a supported graph size or a cross-device time budget.

## Interaction checks

The offline browser suite exercises keyboard focus and Escape, filter changes and edits, warning recovery, reduced motion and a 360 × 740 viewport. Manual checks on that viewport covered the initial graph and Focus Mode. The muted foreground changed from #66748F to #A1AFC9, increasing its contrast against #1D2536 from 3.25:1 to 6.93:1. The checks cover selected interactions and palette colors. A full accessibility audit remains outside their scope.

## Workspace v0.6 candidate

Run `npm run benchmark:workspace` with Node 24.21.0. Local medians in milliseconds on macOS arm64, seven runs after one warmup.

| Files | Nodes | Parse and index | Edit and reindex one file | Build search and query | Workspace Insights |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 10 | 1,000 | 3.08 | 0.24 | 0.39 | 1.46 |
| 100 | 10,000 | 26.72 | 0.24 | 2.75 | 13.78 |

Each generated Mermaid file has 100 uniquely named nodes in a chain. The edit adds one node and edge. The benchmark checks that a different file retains its indexed objects. It excludes rendering, storage and disk I/O. Repeated names can generate many more candidate pairs. These results do not predict that workload. The offline browser suite separately checks keyboard navigation through 10,000 appearances at 360 px width.
