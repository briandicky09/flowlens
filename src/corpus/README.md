# Self-authored parser corpus (roadmap phase 1, task 1.5)

111 self-authored diagrams (30 flow, 27 sequence, 24 state, 30 class),
organized in two tiers per diagram kind under `<kind>/unit/` and
`<kind>/complex/`:

- **`unit/`**: one minimal fixture per shape, edge type, or syntax
  feature that each parser currently recognizes and maps to a semantic
  field (a `NodeKind`, `EdgeKind`, or documented `ext` bag key) -
  effectively a fixture per parser-checklist item, cataloged and
  human-signed-off before authoring began.
- **`complex/`**: composite, multi-feature diagrams that read like
  plausible real-world examples (a signup flow, a microservices
  architecture, an incident escalation, an order lifecycle, a class
  hierarchy, and so on), collectively restoring the same syntax-feature
  coverage the corpus exercised before this replacement (subgraphs,
  fragments, composite states, namespaces, direction overrides, etc).

Nothing here is sourced from Mermaid's own documentation or examples.
This corpus previously used diagrams pulled straight from Mermaid's
docs, specifically so it wouldn't be written by the same mind as the
parsers (see the roadmap's phase 1 concern note) - but reusing someone
else's example diagrams wholesale, rather than writing new ones, isn't
a good look for a project's own test fixtures long-term, so every
fixture here was authored from scratch instead.

Each `<name>.mmd` has a sibling `<name>.golden.json`: the exact parsed
IGM output (with `meta.createdAt` normalized to a fixed timestamp,
since that field is real-time and can't be pinned). `corpus.test.ts`
discovers `.mmd` files recursively, one level deep, so it finds files
sitting directly under `<kind>/` as well as under `<kind>/unit/` and
`<kind>/complex/`. It re-parses every file and diffs it against the
golden JSON - a parser change that alters real-world output shows up as
a failing test here, not as a surprise later. Regenerate after an
intentional change with:

```
npx tsx src/corpus.test.ts --update
```

Always review the resulting `git diff` on the golden files before
committing - that diff *is* the change under review.

## Known gaps (deliberately unfixed, not silently mis-parsed)

These produce a warning rather than a crash or a silent wrong answer.
Corpus-wide warned-line ratio is 1.6% (580 lines, 9 warned), against
the roadmap's <5% exit criterion for phase 1.

- **Sequence**: participant type/shape metadata (`participant
  Alice@{ "type": "database" }`), the `link`/`links` actor-metadata
  directives, and the `()` create/destroy arrow shorthand.
- **Class**: multiplicity/cardinality annotations (`"1" --> "many"`),
  generics (`Square~Shape~`), backtick-quoted class names with spaces,
  and lollipop interface notation (`Class --() Interface`).

Flow has no known gaps in this warned sense. This section previously
(and incorrectly) listed the newer `id@{ shape: x, ... }` syntax as
producing a warning - it doesn't. Individual shape *names* in that
syntax are silently discarded rather than mapped to a `NodeKind` (only
`label:` is extracted), the same "tolerated, not warned" bucket as
`classDef`/`style`/`linkStyle`/`click`/nested `direction` lines. The
gap itself is real - Mermaid ships dozens of shape names, and mapping
them all is exactly the 100%-coverage tarpit the roadmap warns against
- it just doesn't surface as a `ParseWarning` the way this list implies.

If any of these become common enough in your own diagrams to matter,
revisit deliberately - don't let an agent chase them reactively.
