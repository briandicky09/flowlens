# Review one diagram in a pull request

The [composite Action](../action.yml) runs the FlowLens CLI on a Linux runner with Node 24, npm and Git. It writes Markdown to the job summary and exposes JSON to later steps. The review job stays read-only. An optional second job can publish one PR comment.

## Try it in FlowLens

The [example workflow](../.github/workflows/diagram-review.yml) targets `examples/parity/orders.mmd`. The base branch must already contain the Action and workflow. Open a pull request removing `Orders --> Queue`. The [base rules](../examples/review-rules.json) require Checkout to reach Queue. Expect a blocked review with the removed edge and the unreachable endpoints. Restore the connection to clear the violation.

For another repository, use the same workflow layout. Set the first checkout's `repository` to `izavdev/flowlens` and its `ref` to a reviewed full commit SHA containing the Action. Keep the second checkout in the PR repository. Replace the example paths in the trigger and step inputs. Remove the optional rules input if the base has no rules. The workflow in this branch is a development preview.

## Trust and revisions

Use the [pull_request event](https://docs.github.com/en/actions/reference/workflows-and-actions/events-that-trigger-workflows#pull_request) with `contents: read` and no secrets. Keep the trusted tools checkout separate from PR data. Use [checkout](https://github.com/actions/checkout) with credentials persistence disabled. Do not run a PR checkout as a local Action.

The example uses the PR merge commit only to fetch both parents, including the head of a fork. The comparison uses the exact event base and head SHAs, not the synthetic merge result. For other events, fetch both commits and specify full SHAs. The runner reads regular Git blobs only. It ignores working-tree changes and rejects symlinks, missing files and files above 4 MiB each. A new or deleted file has no pair and produces an input error. To review a rename, specify both names.

The build runs `npm ci --ignore-scripts` in the trusted Action directory followed by the CLI build. It needs package registry access or a populated cache. The CLI runs in a fresh temporary directory without inherited credentials. Only the base commit supplies rules. Review diagram contents before showing summaries to others, since reports may include labels and warning text.

## Inputs

| Input | Meaning |
| --- | --- |
| `diagram` | Required head file path relative to the repository root |
| `before` | Base file path, defaults to the same path |
| `repository` | Checkout directory beneath the workspace, defaults to the workspace |
| `base`, `head` | Full commit IDs, default to the pull request base and head |
| `rules` | Optional JSON file path in the base revision |

## Results

The `report` output is the path to a temporary JSON file on the same runner. Each run gets a separate directory. Save it in a later step if you need it after the job. The `exit-code` output is 0 for no blocking violation, 1 for a blocking violation with a report, or 2 for an input error without a report. Both nonzero outcomes fail the review step. A build failure occurs before these outputs exist. Check coverage and inconclusive findings even for code 0.

For example, after a step with `id: review`, read its output even on a policy failure.

```yaml
- name: Read report coverage
  if: ${{ !cancelled() && steps.review.outputs.report != '' }}
  env:
    REPORT: ${{ steps.review.outputs.report }}
  run: jq -r '.coverage' "$REPORT"
```

The [job summary](https://docs.github.com/en/actions/reference/workflows-and-actions/workflow-commands#adding-a-job-summary) includes the compared commit prefixes. Above 950,000 bytes the Action substitutes a short notice. The JSON report stays intact. The CLI process is limited to 60 seconds and 32 MiB per output stream.

## Optional pull request comment

The [example workflow](../.github/workflows/diagram-review.yml) leaves comments off by default. Once the publisher is on the base branch, set the repository Actions variable `FLOWLENS_PR_COMMENTS` to `true` to opt in. Remove the variable to stop future updates. Existing comments remain. No personal access token is needed.

The review job emits a `counts` output containing fixed numeric fields, or the literal `invalid` on input failure. This output is sufficient to build the comment. The separate publisher checks out only the base revision's publishing script and uses the job token with `contents: read` and `pull-requests: write`. It never runs a PR script or downloads a PR artifact. Keep the workflow definition itself under trusted review.

- **Scope.** Same-repository pull requests only. Forks keep the review summary. The publisher checks that the PR is open and that the live base and head still match the event before writing.
- **Content.** The comment contains the commit prefix, change totals, review counts and a run link. The 2 KiB limit applies to the complete body. File names, labels, node IDs, raw diagnostics and diagram sources are excluded. Full evidence remains in the review job.
- **Reruns.** The publisher searches all pages of [issue comments](https://docs.github.com/en/rest/issues/comments) for a matching first-line marker owned by `github-actions[bot]`. It updates that comment, skips an identical body and leaves user comments alone. The example uses the review ID `orders`. For additional diagrams, choose distinct stable IDs of 1–48 lowercase letters, digits or underscores and matching concurrency groups per PR.
- **Fallback.** Missing write access, API errors or invalid counters leave the original review summary available. A publication error cannot turn a blocked review into a success. An older comment can remain visible, so check its commit prefix.

Run `npm run test:action` to exercise the fork fixture and mock comment API. The tests never send a real comment. After enabling the feature, verify two runs on a same-repository PR, then confirm that a fork PR still has a summary and skips the comment job.

## Reproduce locally

Run `npm run test:action` after installing dependencies. The test builds a temporary fork, merge commit and shallow checkout, changes rules in the fork, and compares the Action JSON byte for byte with CLI output. It also tests reruns, renamed files, missing inputs and invalid revisions.

To reproduce a review manually, save the two committed blobs as `before.mmd` and `after.mmd` and the base policy as `rules.json`. These fixed names keep report paths stable even for DOT and IGM JSON. The CLI detects the format from the contents.

```sh
node dist/cli/flowlens.mjs diff before.mmd after.mmd --rules rules.json --format json > report.json
```
