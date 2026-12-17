# Workflows

[Workflows](src/extension.ts) registers `/eval` with
`api.register_command`. With `api.replay`, it also registers
[`workflow_advice`](src/advice.ts) and the host's `workflow` tool
with `api.register_tool`. Advice reads saved comparisons and workspace
history without running trials.

`ctx.replay.turns()` lists masked edit previews. `ctx.replay.save_requested_case()`
uses the original `/eval` arguments. The host runs replays; the
extension registers the tool descriptor without a `run` function.

Run `/eval help` to check the command without running a trial. See
[Workflows](../../docs/workflows.md) for replay examples.

[Build and test with the packed CLI](../README.md)
