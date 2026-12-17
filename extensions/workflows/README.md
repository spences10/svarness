# @svarness/workflows

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/workflows?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/workflows)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/spences10/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/spences10/svarness/main/assets/readme-hero.png)](https://svarness.com)

Save a coding task and replay it with different models. Compare
results, time and cost, or ask for advice based on previous runs.

## Install

```sh
svarness install npm:@svarness/workflows
```

In an open session, run `/reload`, then `/extensions` to check the installation.

## Replay tools

[Workflows](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/extension.ts) registers `/eval` with
`api.register_command`. With `api.replay`, it also registers
[`workflow_advice`](https://github.com/spences10/svarness/blob/main/extensions/workflows/src/advice.ts) and the host's `workflow` tool
with `api.register_tool`. Advice reads saved comparisons and workspace
history without running trials.

`ctx.replay.turns()` lists masked edit previews. `ctx.replay.save_requested_case()`
uses the original `/eval` arguments. The host runs replays; the
extension registers the tool descriptor without a `run` function.

Run `/eval help` to check the command without running a trial. See
[Workflows](https://github.com/spences10/svarness/blob/main/docs/workflows.md) for replay examples.

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
