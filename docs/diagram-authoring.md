# Authoring diagrams for FlowLens

Start with a question someone will ask during a change. “Can Checkout still deliver orders to Queue?” needs a route. “Who receives the acknowledgement?” needs a message sequence. Keeping those questions separate makes each answer easier to verify.

Choose [brownfield adoption](#brownfield-adopt-one-existing-route), [greenfield setup](#greenfield-start-with-one-decision) or [an incremental change](#incremental-changes-review-one-patch).

## Decide how much to document

Start with the smallest view that answers a review question. These ranges are starting points for discussion, not parser limits or coverage targets.

| Depth | Question | Starting scope | When to stop |
| --- | --- | --- | --- |
| L0 · System context | Which systems exchange data across a boundary? | 5–15 systems or actors | The external parties and boundary are clear |
| L1 · Components | Which services, stores and queues carry this route? | 10–30 components, fewer for a small system | A reviewer can trace the protected route |
| L2 · Scenario or lifecycle | Who acknowledges delivery, or which transitions are allowed? | One critical scenario, often 5–15 participants or states | The relevant ordering, failure or recovery is explicit |
| L3 · Implementation | Which internal relationship enforces a decision? | Only the types or methods needed to answer it | A source link or test explains the remaining detail |

Skip levels that add no evidence. For a brownfield payment failure, start with the affected L1 route and add an L2 retry sequence only if order or idempotency matters. In a new single-service repository, one small overview may suffice. Avoid hand-maintaining inventories of DTOs, CRUD calls and methods. Split a crowded view when it mixes questions, even if it fits the suggested range.

Track coverage by **named risks**. For each critical route record the question, view, evidence and known gaps in the index. For example, the Checkout → Queue rule checks delivery reachability. It leaves retries and duplicate delivery unverified. More diagrams alone do not close those gaps.

### Limit agent context

Read the change list and index first. Find affected IDs and aliases, then inspect their immediate neighbors. Expand to a route, sequence or source excerpt only if a specific claim remains unresolved. Keep IDs and citations across calls. Stop once the question is answered. If a limit prevents verification, record the gap and the next query.

For a first experiment, budget 200–500 tokens for lookup, 300–800 for neighbors, 500–1,500 for an optional scenario, 300–800 for comparison and 300–600 for the report. The full sequence totals 1,600–4,200 tokens before overhead. These are unmeasured planning estimates. Skip unnecessary steps. [Benchmark #25](https://github.com/izavdev/flowlens/issues/25) compares total input and output tokens, including tool overhead and retries, against reading all documents on the same task. Check answer quality and citations before claiming savings.

## Brownfield: adopt one existing route

Suppose a repository already has a wiki overview, Mermaid blocks in service READMEs and an old sequence diagram that calls Orders “API”.

1. **Inventory before editing.** Search for the service name, its IDs, old names and endpoints. Include generated diagrams and their generators. Record where each view lives, which revision it describes and who maintains it. Link to the authoritative copy. Edit the generator input for generated views.
2. **Pick one path touched by current work.** Follow Checkout through the Orders handler to the queue publisher. Check routing configuration and a delivery test. Record evidence as repository links in the nearest README. A configured route alone cannot establish that a particular deployment uses it.
3. **Capture a baseline.** Run the [checks below](#verify-the-example) on the current source. For embedded Mermaid, extract just the block into a temporary file and retain its original path and line offset for review. Keep a list of skipped statements, unsupported views and unresolved names.
4. **Resolve only the identities you need.** If an old participant named API calls a different endpoint, keep it separate. If ownership is unclear, ask the maintainer which service it denotes. Preserve established IDs even when they are short. Use a reviewed alias or link before considering a mass rename.
5. **Ship a small first change.** Correct one verified route, link its view from the nearest index and record any conflicting evidence. Leave unrelated diagrams in place. If adopting CI, start with an advisory check and promote a verified invariant to a blocking rule once the team agrees.

If the code and a diagram disagree, first check whether the diagram describes a proposal, a deployed release or the current branch. Keep the discrepancy visible until the intended scope is clear.

## Greenfield: start with one decision

For a new checkout service, decide whether orders must reach a queue. Sketch the smallest proposed flow that can answer that question. The [initial overview](../examples/review/before.mmd) uses four stable IDs.

```mermaid
flowchart LR
  Checkout --> Orders
  Orders --> Queue
  Queue --> Billing
```

Define the arrows in the index. Here they follow order delivery, so Queue → Billing means Billing consumes orders from Queue. A diagram of network calls could point the other way.

A first commit can contain just `docs/architecture/README.md` and `overview.mmd`. Follow existing repository conventions where available. A useful initial index entry looks like this.

| Question | View | Status | Evidence to check |
| --- | --- | --- | --- |
| Can Checkout deliver to Queue? | overview.mmd | Proposed | Design decision and planned delivery test |

As implementation lands, link the actual handler, configuration and test. Mark the view observed only after checking those sources. Keep proposed alternatives separately labeled. Add a sequence for ordered interactions, a state diagram for allowed transitions or a class diagram for type relationships when a concrete question requires one.

## Keep identity stable across views

- Reuse the same explicit ID for the same thing. For example, `Orders[Orders API]` in a flowchart and `participant Orders as Orders API` in a sequence share the ID `Orders`. Give a distinct legacy service its own ID such as `LegacyOrders`.
- Keep a display name separate from its ID. A service, a domain class and a lifecycle state can all contain “Order” without representing the same entity. Use **Bind lifecycle** to associate a state diagram with its owner.
- When names diverge, keep a short table of ID, meaning, aliases and evidence in the architecture README. This is a human convention. FlowLens does not import that table.
- In **Entities → Entity Matching**, inspect the document, kind and source line. Use **Confirm** for verified equivalents, **Reject** for distinct namesakes and leave uncertain pairs open. Matching IDs, normalized labels and aliases only suggest candidates. Confirmation can join whole groups, so inspect existing members first.

A workspace export embeds its own source copies and decisions. Editing a repository file does not refresh that snapshot. If the team shares an export, update existing workspace documents in place, review inactive links and export again. Deleting and re-adding a document loses decisions. A label, ID or type change can invalidate a link even when the filename stays the same. [Workspace details](../README.md#review-matching-suggestions)

## Incremental changes: review one patch

Start from the changed behavior and search for the affected IDs and aliases in every view. Check the meaning of each arrow before deciding what to edit.

| Change | Action | Review check |
| --- | --- | --- |
| Internal refactor with the same observable contract | Leave the diagrams alone | Verify any linked evidence still resolves |
| A route, transition or message changes within the existing scope | Edit the existing view in place | Compare against its base revision and explain changed edges |
| A new question needs a different ordering, scope or level of detail | Add one view and link it from the index | Reuse existing IDs and state what the new view omits |
| One diagram mixes unrelated scenarios | Split by question, retaining an overview | Update inbound links and review workspace matches for moved elements |
| A service changes display name | Preserve its ID and review labels and aliases | Recheck inactive decisions and any rules that reference IDs |
| A component or scenario is retired | Remove obsolete edges and retire views that no longer answer a live question | Check references, route policies, exports and historical links |

### Worked PR: introduce Dispatch

1. **Update the route.** In the [revised overview](../examples/review/fixed.mmd), replace `Orders --> Queue` with `Orders --> Dispatch --> Queue`. Keep Checkout and Billing unchanged. If the PR only changes routing, stop here after verification.
2. **Add a view when needed.** Suppose a design discussion also asks who handles receipt. Add the [proposed acknowledgement sequence](../examples/review/dispatch.mmd) and link it from the index. The acknowledgement is a design assumption requiring separate evidence. It cannot be inferred from the overview.
3. **Check both answers.** Checkout must still reach Queue. In the proposed sequence, Queue acknowledges Dispatch. Billing is outside this interaction. Its absence from the sequence says nothing about its removal from the system.

## Use diagrams as PR evidence

First identify the claim. “The imported route still exists” and “production delivery still works” require different evidence. Record the exact base and head revisions. Look at changed code, contracts, configuration and diagrams, including both paths of renames. Use the repository index to select views and explain exclusions. The proposed [path mapping](https://github.com/izavdev/flowlens/issues/24) will help select candidates. A path match alone establishes no dependency.

For each affected view, compare the two revisions, inspect warnings and check agreed rules from the base. Cite the changed edge or a witness path. Link code or test evidence separately and label agent judgments. For an added view, analyze its first version. For a deletion, check callers, references and policies against the base. The current paired Action needs both files, so report an unpaired view explicitly.

### Proposed review outcomes

Use these labels in the review narrative. The [current Action](github-action.md#ci-checks-and-line-annotations) reports `passed`, `warning`, `policy-failure` or `input-error`. Keep that status and the exit code alongside the assessment. A successful job can include warnings or a changed graph.

| Outcome | Evidence required in the stated scope | Review action |
| --- | --- | --- |
| `violation` | A confirmed breach of a blocking rule | Block on the required check and cite the rule |
| `unknown` | A material gap such as an unmapped change, missing endpoint, incomplete import or failed check | Request the specific missing evidence |
| `changed` | A verified architectural delta with adequate coverage and no blocking breach | Ask a reviewer to inspect the delta and affected scenarios |
| `unchanged` | The relevant checks ran with adequate coverage and found no delta in that scope | Clear only that architectural question |

Assess each scope separately. For the summary use the first applicable row above. Keep confirmed changes and gaps visible even when a different outcome takes precedence. A missing endpoint does not prove a broken route. A skipped check does not count as a pass. Merge still depends on repository policy, tests and other required reviews.

### Copy into a PR

```text
Question and scope    <contract or route, affected components>
Revisions             <base SHA> → <head SHA>
Selection             <changed paths, selected views, exclusions and reasons>
Diagram evidence      <delta, route witness, file and line links for each revision>
Code evidence         <source/test links, agent inference, checks not run>
Checks                <base rules, raw status, exit code, report link>
Coverage gaps         <warnings, unresolved identities, missing inputs>
Assessment and action <outcome per scope, next reviewer action>
```

Keep the summary short. Link the full report instead of pasting entire diagrams. Never claim code parity from an empty diagram diff. [Source verification #26](https://github.com/izavdev/flowlens/issues/26) is planned for v0.9 and will cover selected static C# dependencies only.

### Examples using the delivery route

| Patch | Evidence | Assessment |
| --- | --- | --- |
| Internal helper refactor | Same graph, reviewed unchanged public contract and relevant contract test passing | `unchanged` for the reviewed contract. Cite the diff and test run |
| Publisher configuration changed, diagrams untouched | Identical files, destination unverified | `unknown` for delivery. Check the configured destination and delivery test |
| [Dispatch added](../examples/review/fixed.mmd#L3) | [Direct edge](../examples/review/before.mmd#L3) replaced. Checkout → Orders → Dispatch → Queue survives | `changed` for the route structure, even with a passing rule. Review the new handoff |
| [Delivery removed](../examples/review/after.mmd) | Both endpoints remain but the base rule finds no Checkout → Queue path | `violation` for the modeled route. Restore a path or review the policy separately |

The first two cases illustrate hypothetical code reviews. The last two can be reproduced with the CLI below. Run the same diff with `after.mmd` in place of `fixed.mmd` to see the blocking result.

## Verify the example

Run from the FlowLens checkout with Node.js 24 after `npm ci`.

```sh
npm run build:cli
node dist/cli/flowlens.mjs analyze examples/review/before.mmd
node dist/cli/flowlens.mjs analyze examples/review/fixed.mmd
node dist/cli/flowlens.mjs analyze examples/review/dispatch.mmd
node dist/cli/flowlens.mjs diff examples/review/before.mmd examples/review/fixed.mmd --rules examples/review-rules.json
```

Expect one added node, two added edges and one removed edge. The [required route](../examples/review-rules.json) from Checkout to Queue survives. The sequence has four participants and four messages. Its cyclic group contains Dispatch and Queue because the acknowledgement travels back. This alone gives no evidence of a retry loop.

Read stderr even on exit code 0. Partial imports can succeed, and some unsupported syntax is silently ignored. Inspect [parser coverage](../src/corpus/README.md) and check the rendered views. For a new diagram, analyze it directly. For an edit, compare the same view across revisions.

In the PR, state the question, changed paths, evidence checked, unresolved assumptions and any warnings. A passing route check establishes connectivity in the imported diagram only.
