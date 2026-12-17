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

From the intended release state on `main`:

```bash
pnpm run version
git diff
git status --short
```

`version` applies pending Changesets to each affected `package.json`
and `CHANGELOG.md`, installs dependencies and runs `pnpm run format`.
Review and commit the changes, including new changelogs.

## Check the release

From the repository root, preview the unpublished versions and pack
them without publishing:

```sh
pnpm exec changeset publish-plan
pnpm exec changeset pack --out-dir "$(mktemp -d)"
```

Each extension builds its JavaScript entry during `prepack`. See the
[extension checks](https://github.com/spences10/svarness/blob/main/extensions/README.md)
for testing against a packed CLI.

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
Release.
