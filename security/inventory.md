# Inspect a release candidate

The [inventory script](../scripts/release-inventory.ts) produces a
CycloneDX 1.5 JSON file beside each packed CLI and extension. Each
report describes _that tarball on that platform_, not every install of
the version. Nothing is published to npm.

## Generate the reports

Use a clean checkout of the candidate containing this script and all
`extensions/`. The older runtime baseline in the [index](README.md)
does not contain the inventory tool. Use the Node and pnpm versions in
the [root manifest](../package.json) and npm with `npm sbom` support.
Run from the repository root on Linux:

```sh
pnpm install --frozen-lockfile
out=$(mktemp -d)
node scripts/release-inventory.ts "$out/inventory"
ls "$out/inventory"
```

The equivalent
[Release inventory workflow](../.github/workflows/inventory.yml) is
manually dispatched. It uploads the archives, install lockfiles and
reports as a GitHub Actions artefact identified by commit. It has
read-only repository access and no npm publishing step. For a release
review, retain the matching reports with the release evidence before
the run expires. A locally modified checkout is marked
`svarness:modified=true`; it is not evidence of a clean release build.

## Match the bytes before using a report

For example, from the output directory, with `jq` and `openssl`:

```sh
set -eu
set -- svarness-*.cdx.json
report=$1
archive=$(jq -r '.metadata.properties[] | select(.name=="svarness:archive").value' "$report")
expected=$(jq -r '.metadata.properties[] | select(.name=="svarness:integrity").value' "$report")
actual="sha512-$(openssl dgst -sha512 -binary "$archive" | openssl base64 -A)"
test "$actual" = "$expected"
# Only for an already published version:
spec=$(jq -r '.metadata.component | .name + "@" + .version' "$report")
test "$(npm view "$spec" dist.integrity)" = "$expected"
```

For an extension set `report` to its own file instead. If either
comparison fails, do not attribute the report to the npm package.
Packing the same revision again does not guarantee byte identity.
Integrity does not establish who built the package. Check
`npm view "$spec" dist.attestations --json` and use
`npm audit signatures` in a disposable npm install to verify registry
signatures and available attestations. A successful signature check
alone does not establish provenance. Verify the attested repository,
workflow and revision; record missing evidence as unverified.
[Trusted publishing](https://github.com/svarness/svarness/issues/875)
is deferred.

## Replay the dependency resolution

Keep the archive beside its matching `.install` directory. In a
disposable copy on the recorded platform, run the following from that
directory. Compare the package URLs in the npm report with the packed
component and the `installed` entries in the corresponding inventory.

```sh
npm ci --ignore-scripts --omit=dev --no-fund --no-audit
npm sbom --omit=dev --sbom-format=cyclonedx
```

The lockfile describes this inspection, not a new dependency policy
for users. Review registry URLs in privately generated lockfiles
before sharing them.

## What the report covers

- `metadata.component` identifies the packed package. Metadata
  includes its SHA-512 integrity, source commit, working tree status,
  platform, Node and npm versions. First-party workspace code is
  covered by the source revision, not listed as separately installed
  dependencies.
- `svarness:origin=installed`: each tarball gets a fresh npm install
  omitting development dependencies and disabling install scripts. The
  script compares `npm ls` package URLs with `npm sbom` and checks the
  installed tarball hash. npm resolves ranges at install time;
  registry state, cache, optional dependencies, OS and architecture
  can change that set. The pnpm lockfile controls the source build,
  not a customer's npm install.
- `svarness:origin=bundled`: the
  [CLI build](../apps/terminal/build.ts) records module inputs for the
  terminal, resize worker and dashboard. For extensions, a second
  in-memory build must match every installed JavaScript chunk byte for
  byte. Packages can be both installed and bundled. Build tools are
  excluded unless their code enters a bundle. The versioned Oxc
  runtime helper is included. Other virtual helpers without a package
  identity appear as `svarness:generated`.
- `licenses` reflects package declarations. `svarness:notice` lists
  top-level licence, copying or notice files in the inspected package
  directory. For bundled inputs these are source files, _not proof of
  redistribution_. Review `svarness:review` entries, licence terms and
  the actual distributed notices before relying on them.
- `svarness:binary` identifies common native and WebAssembly file
  extensions in installed packages. It does not analyse binary
  contents, find all vendored code, run postinstall downloads or
  include external executables, provider services or packages
  installed later.

List items for manual review across the CLI and extensions:

```sh
jq -r '(.metadata.component, .components[]) as $c | $c.properties[] |
  select(.name=="svarness:review") | [$c.purl, .value] | @tsv' *.cdx.json | sort -u
```
