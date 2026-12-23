---
name: flowlens-init
description: Prepare a new or existing repository for FlowLens architecture documentation. Use for first-time setup, adopting existing Mermaid diagrams or resuming onboarding. Focus on one reviewable architecture question and an index. Routine edits to an individual diagram and PR reviews are separate tasks.
---

# Initialize FlowLens documentation

Leave the target repository with one useful architecture question, a view that answers it and a short index entry linking the two. Work in the user's repository, independent of where this skill is installed. Match the documentation language and conventions. For a plan-only request, report the proposed changes without writing.

## Inspect before writing

- Read local instructions, working tree status, the nearest documentation index and relevant design decisions. List candidate files first. Look for Mermaid blocks in Markdown, .mmd, .mermaid, DOT, IGM JSON, workspace exports, rule files, generated views and their inputs. Include untracked work. Respect ignored paths and repository boundaries.
- Pick the requested feature or one concrete risk supported by the available evidence. Search for its IDs and aliases before opening full documents. Inspect just enough source, tests and configuration to check the relevant boundary. For a monorepo, keep the first slice within the requested area.
- Identify the authoritative source and whether each claim is observed, proposed or unresolved. Cite repository-relative evidence. A passing parser, matching name or exported snapshot alone cannot establish deployed behavior.

## Choose the smallest useful change

**Existing project.** Prefer an existing view, including a fenced Mermaid block. Link its file and heading from the nearest maintained index. A workspace export embeds copies that can drift from live sources. Keep generated outputs and snapshots intact. If a new view is necessary, use verified relationships only and record uncertainties beside it. Preserve old IDs, paths, unrelated diagrams and local edits. Record contradictory evidence instead of silently resolving it. No bulk conversion or migration.

**New project.** Start from the user's design intent. In the absence of conventions, create docs/architecture/README.md and overview.mmd in that directory. If there is no domain evidence, use a clearly marked provisional system boundary and ask “What is inside the initial scope?” A valid minimal view is:

```mermaid
flowchart LR
  System[Proposed system]
```

Replace this fallback with a specific proposed view whenever the request supplies a scenario. Never invent queues, integrations or deployment facts. Mark the proposal in the index and identify what would verify it.

**Repeat run.** Match existing entries by question and target, including relative links and heading anchors. Check previous work before creating any files. If the selected slice is covered, verify and report it without rewriting or moving it. Repair missing links or missing evidence only when supported. Avoid timestamps, duplicate sections, fresh placeholder views and incidental formatting changes.

## Write the index and view

Follow the existing index format. Include the question, relative link, scope and arrow meaning, status, evidence or planned verification, and gaps. Name relevant unmapped areas or state that coverage outside the slice is unassessed. Keep the entry compact.

- Choose context (L0) for boundaries, components (L1) for a route, a sequence or state view (L2) for ordering or transitions. Use implementation detail (L3) only if a code link cannot answer the question. Skip empty levels. Add a separate view only for a distinct question.
- Reuse stable IDs across views, e.g. Orders[Orders API] in a flowchart and participant Orders as Orders API in a sequence. Keep distinct namesakes separate. Suggest manual Entity Matching for verified equivalents. Label or type changes can invalidate existing decisions.
- For a verified slice, offer an optional mapping from source paths to component IDs and the view in the handoff. Use a supported repository mapping format only if present and requested. Until FlowLens issue #24 defines one, a human-readable suggestion suffices. Never infer identity or complete coverage from a path. Leave CI, dependencies and repository policy alone unless explicitly requested.

## Verify and hand off

Check relative links, focused changes and untracked files. Where available run the existing FlowLens CLI with `flowlens analyze <view>` or `node dist/cli/flowlens.mjs analyze <view>`. For embedded Mermaid, use the block alone via stdin with `analyze -`. Review warnings even on exit 0. For edits compare saved before and after versions of the same view with `diff`. Never replace existing work to obtain a baseline.

If the CLI is unavailable, perform a manual check and identify the unverified import. Report the selected question, files reused or added, evidence, remaining gaps and the next useful check. A clean diff alone cannot establish unchanged architecture.
