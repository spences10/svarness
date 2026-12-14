---
title: Package releases
tags: [releases, changesets, npm]
aliases: [Publishing svarness]
---

# Package releases

Only the CLI, [`svarness`](../apps/terminal/package.json), is
published to npm. Every `@svarness/*` workspace package is private and
bundled into it. The repository uses
[Changesets](https://github.com/changesets/changesets): the
[root scripts](../package.json) apply versions and publish, and the
[Changesets configuration](../.changeset/config.json) sets public
access and leaves private packages unversioned and untagged.

## Prepare release intent

Inspect pending Changesets:

```bash
pnpm exec changeset status
```

Add a Changeset for a user-visible change with `pnpm run changeset`.
Describe the change, including migration details if behaviour breaks.

## Apply versions and review

From the intended release state on `main`:

```bash
pnpm run version
git diff
git status --short
```

`version` applies pending Changesets (bumping
`apps/terminal/package.json` and writing its `CHANGELOG.md`), then
runs `pnpm run format`. Review the version and changelog, then commit
the intended files.

## Check the package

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
[the package's scripts](../apps/terminal/package.json)): the
`@svarness/*` workspace packages are bundled into `dist/`, so they are
left out of the published `package.json`, then the file is restored.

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

`release` requires a clean working tree and index, builds the package,
then runs `changeset publish`. Run it after the release changes are
committed and reviewed.

Publishing creates a local `svarness@<version>` tag. Pushing commits
and tags is a separate step; the release script does not push or
create a GitHub Release.
