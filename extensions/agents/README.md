# Agents

The [entry point](src/extension.ts) registers `/agents` and a
provider with `api.register_agents`. The
[team](src/team.ts) schedules turns, routes [mail](src/mailbox.ts) and
handles worktree and sandbox results. The
[peer inbox](src/peer-inbox.ts) keeps pending letters with their
original session. The [channel](src/peer-channel.ts) sends messages
through [local Unix sockets](src/peer-sockets.ts). The host supplies
identity, validation, queue access and receipt recording through
`peers(host)`.

Run `/agents` to open the picker without starting a model turn. See
[Agents](../../docs/agents.md) for workspaces and messaging.

[Build and test with the packed CLI](../README.md)
