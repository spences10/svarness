---
name: extension-boundaries
# prettier-ignore
description: Use when changing an independent extension, the host capabilities it consumes or how either is packaged.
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
