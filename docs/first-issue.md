# Add a parallel delivery edge to the importer parity fixtures

Suggested labels: `good first issue`, `tests`

## Why

Two links can connect the same pair of services for different reasons. A parser that silently merges them would lose a label while preserving every reachable node. The shared example currently has one link per pair.

## Task

Add a second directed edge from Queue to Audit with the label `replay` in all four files under [examples/parity](../examples/parity). Keep the original unlabeled connection. Declare the labeled edge first in DOT and last in Mermaid to exercise order-independent matching.

- Mermaid uses `Queue -->|replay| Audit`.
- DOT uses `Queue -> Audit [label="replay"]`. Keep the graph non-strict.
- IGM JSON uses a second edge with ID `Queue->Audit#1`, kind `flow`, label `replay` and `directed` set to true.
- LINKS uses `Queue Audit replay`.

Update the expected connections in [the parity test](../src/importer-parity.test.ts) and the counts in [the importer guide](importers.md#check-equivalent-inputs). Add an assertion that a downstream trace from Queue contains **both** Queue-to-Audit edge IDs, irrespective of which ordinal carries the label. No production code changes should be needed.

## Expected output

- Each reader returns six nodes, seven directed edges and zero warnings.
- The connection list contains both `Queue->Audit` and `Queue->Audit:replay`. Keep the list as an array so duplicates remain visible.
- Queue still reaches Audit, Billing and Orders. The shortest Checkout-to-Audit path still goes through Orders.
- Comparing any two encodings reports no changes and no ambiguity.

Run `npm run test:parity`, `npm test` and `npm run typecheck`. Include the results in the pull request.
