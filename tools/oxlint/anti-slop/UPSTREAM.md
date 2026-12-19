# Vendored anti-slop Oxlint plugin

Source: [dmmulroy/anti-slop](https://github.com/dmmulroy/anti-slop),
MIT licence (`LICENSE` in this folder), commit
`13909c9e07590f5a85d93c62712259fe14a883f7`, copied on 2026-11-11 from
`skills/install-anti-slop/assets/anti-slop/`.

- `index.ts` and `rules/`: the generic plugin, registered in
  `vite.config.ts` under `lint.jsPlugins`.
- `vendor/eslint-stylistic/`: has its own `LICENSE` and `UPSTREAM.md`.

Changes from upstream:

- The rules share `typeReferenceName` in
  `shared/type-alias-resolution.ts` and `isNode` in
  `shared/lexical-type-parameters.ts`.

- Removed on 2026-11-11: the Effect plugin and the rules
  `no-module-mocking` and `no-shape-in-symbol-names`.
- Formatted with this repository's `vp fmt` settings (single quotes,
  70 columns, sorted imports). Run `vp fmt` on a fresh upstream copy
  before diffing.
