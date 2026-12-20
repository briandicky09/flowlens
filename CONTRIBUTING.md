# Contributing to FlowLens

Start with the [local setup](README.md#run-locally). A useful first contribution is a small diagram that reproduces a specific parser or tracing issue.

## First contribution

Run `npm run test:parity` to check the same graph in three built-in formats and a local example importer. The [walkthrough](docs/importers.md#try-a-fourth-importer-locally) shows how to register an adapter. The [starter issue](docs/first-issue.md) gives a small fixture change with expected output.

## Report a problem

Use the [reproduction template](.github/ISSUE_TEMPLATE/bug.md) in your issue tracker. Replace names and private details with invented ones. Remove secrets, URLs and comments. A share link contains the original source, so please paste a minimal synthetic example instead.

## Make a change

1. Reproduce the behavior with an assertion in the relevant suite under src. Use parse-source.test.ts for header detection. Register new suites in the package.json test script.
2. Keep syntax decisions in parsers, shared data in [IGM](src/graph-model.ts) and rendering in the viewer. Preserve original source positions.
3. For new corpus coverage, write an original .mmd file under src/corpus/&lt;family&gt;/unit or complex. Run `npx tsx src/corpus.test.ts --update` only for intentional output changes. Inspect every changed golden JSON file and explain the differences.
4. Run the checks below. In the pull request include the original symptom, the expected behavior, the checks run and a screenshot for visible changes. Keep unrelated formatting and generated dist files out of the change.

```sh
npm test
npm run typecheck
npm run build
npx playwright install chromium
npm run test:browser
```

The browser suite opens the built file offline. Rebuild after editing. With Chrome installed, you can skip the Chromium download and use `PLAYWRIGHT_CHANNEL=chrome npm run test:browser` on macOS or Linux. The [Azure pipeline](azure-pipelines.yml) runs these checks on a clean agent and saves the HTML after success.

See [release preparation](docs/release.md) to build and verify the standalone distribution.
