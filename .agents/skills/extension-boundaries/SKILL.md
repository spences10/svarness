---
name: extension-boundaries
# prettier-ignore
description: Use when adding, changing or locally linking an extension, changing its host API or packaging either side.
---

# Decide who owns the change

1. Start with the user-visible behaviour. Can a separately installed
   package implement it with the
   [public API](../../../docs/custom-extensions.md)? Keep the command,
   defaults, policy, feature data and tests there. The host should
   still work when the package is absent.
2. For a missing capability, show the concrete caller and the smallest
   reusable contract. Keep service access and rendering in the host;
   pass data, not private services. Check whether another package
   could use it without a host branch on a package name or command.
3. For a mixed change, explain why both sides changed. Review the
   public contract separately from its consumer. Check what happens
   when a user installs, disables, upgrades or removes the package.
4. Run `pnpm run check:boundaries` with both trees present. Verify the
   host builds, tests and packs without `extensions/`. Run
   `node tools/checks/extension-ci.ts extensions <tarball-directory>`
   against the packed CLI. Each package supplies `check:api`, `build`
   and `test`. See [CI](../../../.github/workflows/ci.yml).

## Local development

1. In `extensions/<folder>`, run `npm run build` after edits. For
   continuous builds with `vp pack`, use `npm run build -- --watch`.
   The [loader](../../../apps/terminal/src/extensions/user/load.ts)
   reads the built entries listed in `package.json` under
   `svarness.extensions`.
2. For a new local link, use the folder name, not the npm name. From
   the persistent checkout root, with `folder` set and the destination
   absent, run:

   ```sh
   personal="${XDG_CONFIG_HOME:-$HOME/.config}/svarness/extensions"
   mkdir -p "$personal"
   ln -s "$PWD/extensions/$folder" "$personal/$folder"
   ```

   Keep a correct link. If a copy or another link exists, report it
   rather than overwriting it. For a requested migration, back up the
   original outside the scanned folder and restore it on failure.

3. Verify the link and each entry resolve to the checkout. Check that
   `extension_files` discovers the entries and each imports with a
   default function. Ask the user to run `/reload` and check
   `/extensions`. Later builds need no copying or relinking.
