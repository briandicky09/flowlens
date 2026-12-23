# Sample PR · Protect delivery to Queue

The original diagram routes Checkout through Orders to Queue. The proposed change sends Orders back to Checkout. The fix restores delivery through Dispatch.

From a source checkout with Node.js 24 and Git, run:

```sh
npm ci
npm run demo:review
```

The demo creates and removes a temporary Git repository. It runs the Action locally on three pairs of revisions, compares each JSON report byte for byte with the CLI, and writes Markdown and JSON to `dist/review`. It makes no GitHub requests. Run it after the viewer build, which clears dist.

| Case | Base policy | Proposed diagram | Expected check | CLI exit |
| --- | --- | --- | --- | --- |
| Advisory | [advisory.json](advisory.json) | [after.mmd](after.mmd) | warning | 0 |
| Blocking | [review-rules.json](../review-rules.json) | [after.mmd](after.mmd) | policy-failure | 1 |
| Fixed | [review-rules.json](../review-rules.json) | [fixed.mmd](fixed.mmd) | passed | 0 |

## Use the downloaded CLI

Put the downloaded CLI, [before.mmd](before.mmd), after.mmd, fixed.mmd, advisory.json and review-rules.json in one folder. Run these commands separately. The middle command intentionally exits with code 1.

```sh
node flowlens-v0.7.0.mjs diff before.mmd after.mmd --rules advisory.json --format markdown
node flowlens-v0.7.0.mjs diff before.mmd after.mmd --rules review-rules.json --format json
node flowlens-v0.7.0.mjs diff before.mmd fixed.mmd --rules review-rules.json
```

## Try a real pull request

In a test fork with Actions enabled, create a branch from the version containing the [workflow](../../.github/workflows/diagram-review.yml). Replace `examples/parity/orders.mmd` with after.mmd. Open a PR against the fork's own base. Verify that the required route fails and the cycle is a warning. Replace the same file with fixed.mmd and push again. Confirm that the review passes. This tests base-branch rules against the existing Orders example. The original base contains other nodes, so structural counts can differ from the local fixture.

Comments are disabled by default. To test them, follow the [opt-in instructions](../../docs/github-action.md#optional-pull-request-comment). A fork-to-upstream PR should only show the review summary.
