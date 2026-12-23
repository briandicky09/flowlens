# Prepare a FlowLens release

Publish standalone HTML and CLI files plus SHA256SUMS.txt as GitHub Release assets. Keep the Action in the tagged source and pin consumers to its full commit SHA. The npm package stays private. Application versions and the IGM schema version change independently.

## Build and verify

Use a clean checkout of the intended public commit. Check the version in package.json and the lockfile, plus the notes in docs/releases. Use the Node version in .nvmrc.

```sh
npm ci
npm audit
npx playwright install chromium
npm run release:prepare
```

Alternatively, with Google Chrome installed, skip the browser download and run `PLAYWRIGHT_CHANNEL=chrome npm run release:prepare` on macOS or Linux. The command runs unit and parity tests, both TypeScript checks, production build and the offline browser suite. After the viewer build replaces dist, the command rebuilds the core and CLI and rechecks the Action and CLI. It packages both files, verifies the packaged CLI against the [sample PR](../examples/review/README.md) and calculates SHA-256 checksums under dist/release. Temporary Git fixtures are isolated. No release is published.

```sh
(cd dist/release && shasum -a 256 -c SHA256SUMS.txt)
```

On Linux use `sha256sum` in place of `shasum -a 256`. Compare the packaged HTML with dist/index.html and CLI with dist/cli/flowlens.mjs. Run the downloaded CLI using Node 24. Confirm the browser tab, wordmark and exported generator versions agree with the release. The version of imported IGM metadata belongs to its original producer.

## Publication checklist

- [ ] Review the public diff, notices and dependency audit. Scan the intended release history for secrets.
- [ ] Have a developer follow the README with their own sanitized graph. Record any setup or tracing issues.
- [ ] Confirm the release commit passed the checks above and matches the intended GitHub branch. Ensure the tag is unused.
- [ ] Create a GitHub release draft targeting that exact commit. Use the version prefixed with v, the matching notes and the three files from dist/release. GitHub supplies the source archives.
- [ ] Review the draft and assets before publishing. Download the published files, verify both digests and repeat the Checkout comparison offline. Verify blocked and fixed CLI results using the downloaded file.
- [ ] If hosting the optional demo, deploy only dist/index.html and check that the hosted page and release artifact have identical bytes.


## v0.7 verification record

- [ ] Verify a hosted PR from a fork and a same-repository PR with a blocked change and a fix. Check annotations, summary and optional comment updates. Local API simulations alone do not establish hosted behavior.
- [ ] Record independent reviewer feedback, including the first command attempted, confusion about exit codes and whether the reviewer found the affected line. No independent review has been recorded yet.
- [ ] Update README download links, roadmap and handover at publication. Rebuild the final release commit in a clean checkout. Confirm the GitHub release notes use working links to the tagged examples and setup guide.
