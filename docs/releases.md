---
title: Package releases
tags: [releases, changesets, npm]
aliases: [Publishing svarness]
---

# Package releases

The [CLI](../apps/terminal/package.json) and each package under
`extensions/` share the [root workspace](../pnpm-workspace.yaml) and
release independently. Installing the CLI does not install extensions.
The repository uses
[Changesets](https://github.com/changesets/changesets): the
[root scripts](../package.json) apply versions and publish, and the
[Changesets configuration](../.changeset/config.json) sets public
access and leaves private packages unversioned and untagged.

## Review release access

The [svarness organisation](https://github.com/svarness) manages
GitHub roles and requires two-factor authentication. Repository
ownership does not grant npm or Cloudflare access. Check each service
when handing over or removing access:

- Merge: review organisation owners, collaborators, teams, installed
  apps and [branch rules](https://github.com/svarness/svarness/rules).
  Both [CI jobs](../.github/workflows/ci.yml), `ci` and `extensions`,
  are required on `main`. A second reviewer is not required.
- Publish: run `npm whoami`, then
  `npm access list collaborators PACKAGE` and `npm trust list PACKAGE`
  for `svarness` and each published package named in
  `extensions/*/package.json`. Review npm teams, tokens and two-factor
  settings separately. Checking the `@svarness` organisation alone
  misses the unscoped CLI.
- Deploy: a merge to `main` can deploy the
  [site and catalogue](../apps/site/README.md#deploy) without an npm
  release. Check Cloudflare members, Worker permissions, the build
  token and the GitHub app's repository selection. The
  [catalogue refresh](../apps/site/src/worker.ts) also reads npm
  listings independently of deployments.

Keep the account inventory private. When access ends, remove the
relevant roles and publishing grants, revoke obsolete keys and tokens,
and repeat these checks.

## Recover release access

With one maintainer there is no second owner to restore access. Check
that the recovery email works and that each service has a backup
factor or recovery codes stored separately from the primary device.
Keep these out of the repository, issues and build logs.

1. Pause publishing. From a trusted device, recover the affected
   account with its backup method or contact the provider if that
   fails.
2. If compromise is possible, revoke affected sessions and
   credentials. Check for unexpected role, workflow, package, tag and
   deployment changes since the last known good release.
   [Report suspected vulnerabilities privately](https://github.com/svarness/svarness/security/policy).
3. Repeat the access review. Compare the intended commit and CI
   results with the [release plan](#check-the-release) and versions
   already on npm before resuming. Verify the Worker deployment
   against the intended commit independently. Don't publish just to
   test access.

## Prepare release intent

Inspect pending Changesets:

```bash
pnpm exec changeset status
```

Add a Changeset for a user-visible change with `pnpm run changeset`.
Select the packages that changed. For example, a change to
`@svarness/talk` alone does not need a `svarness` bump. Describe the
change, including migration details if behaviour breaks.

## Apply versions and review

Start a release branch from the intended revision of `main`:

```bash
pnpm run version
git diff
git status --short
```

`version` applies pending Changesets to each affected `package.json`
and `CHANGELOG.md`, installs dependencies and runs `pnpm run format`.
Review and commit the changes, including new changelogs. Merge the
release pull request after both checks pass. Before publishing, check
out the reviewed revision on `main` and rerun the release plan.

## Check the release

From the repository root, preview the unpublished versions and pack
them without publishing:

```sh
pnpm exec changeset publish-plan
pnpm exec changeset pack --out-dir "$(mktemp -d)"
```

Each extension builds its JavaScript entry during `prepack`. See the
[extension checks](https://github.com/svarness/svarness/blob/main/extensions/README.md)
for testing against a packed CLI.

For a bill of materials and licence inventory,
[inspect the packed release](../security/inventory.md). Compare
tarball integrity before using a report as evidence for a published
version.

## Check the CLI

`pnpm run build` writes `apps/terminal/dist/` (see
[build.ts](../apps/terminal/build.ts)) and copies the root README and
LICENSE into `apps/terminal/`. To check what would be published and
that it runs outside the workspace:

```bash
pnpm run build
cd apps/terminal
pnpm pack --dry-run
pnpm pack --pack-destination /tmp/svarness-pack
mkdir /tmp/svarness-try && cd /tmp/svarness-try
npm init -y && npm install /tmp/svarness-pack/svarness-*.tgz
npx svarness --help
SVARNESS_DB_PATH=:memory: npx svarness --smoke
```

Packing runs `pack.ts` around it (`prepack` and `postpack` in
[the package's scripts](../apps/terminal/package.json)): the private
host packages are bundled into `dist/`, so they are left out of the
published `package.json`, then the file is restored.

The hidden [`--smoke` flag](../apps/terminal/src/smoke.ts) runs tour
steps 1, 3, 4, 5 and 9 headlessly, then loads the observability
dashboard script and stylesheet. It prints an `OK` line for each check
and exits 0 on success.

## Publish

The owner publishes locally after an interactive npm login:

```bash
npm login
npm whoami
pnpm run release
```

`release` checks for unstaged and staged changes to tracked files,
builds the CLI and runs `changeset publish`. This publishes every
unpublished public workspace version, not just packages named in the
latest Changeset. Run it after reviewing and committing the versions.

Publishing creates a local `<package-name>@<version>` tag for each
release. The script does not push commits or tags or create a GitHub
Release. Once npm serves the new version,
[record the matching inventory](../security/inventory.md#record-a-report-after-publication)
for each published package. A candidate report alone is not release
evidence.
