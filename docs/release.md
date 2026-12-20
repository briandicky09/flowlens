# Prepare a FlowLens release

The distribution is a standalone HTML file. The npm package stays private. Application versions and the IGM schema version change independently.

## Build and verify

Use a clean checkout of the intended public commit. Check the version in package.json and the lockfile, plus the notes in docs/releases. Use the Node version in .nvmrc.

```sh
npm ci
npm audit
npx playwright install chromium
npm run release:prepare
```

Alternatively, with Google Chrome installed, skip the browser download and run `PLAYWRIGHT_CHANNEL=chrome npm run release:prepare` on macOS or Linux. The command runs unit and parity tests, both TypeScript checks, production build and the offline browser suite. On success it packages the tested HTML and calculates its SHA-256 checksum under dist/release. It makes no Git or hosting changes.

```sh
(cd dist/release && shasum -a 256 -c SHA256SUMS.txt)
```

On Linux use `sha256sum` in place of `shasum -a 256`. Compare the package with dist/index.html. Confirm the browser tab, wordmark and exported generator versions agree with the release. The version of imported IGM metadata belongs to its original producer.

## Publication checklist

- [ ] Review the public diff, notices and dependency audit. Scan the intended release history for secrets.
- [ ] Have a developer follow the README with their own sanitized graph. Record any setup or tracing issues.
- [ ] Confirm the release commit passed the checks above and matches the intended GitHub branch. Ensure the tag is unused.
- [ ] Create a GitHub release draft targeting that exact commit. Use the version prefixed with v, the matching notes and both files from dist/release. GitHub supplies the source archives.
- [ ] Review the draft and assets before publishing. Download the published files, verify the digest and repeat the Checkout comparison offline.
- [ ] If hosting the optional demo, deploy only dist/index.html and check that the hosted page and release artifact have identical bytes.
