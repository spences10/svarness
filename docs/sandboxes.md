---
title: Sandboxes
description:
  Sandbox providers for agents, their keys and settings, clean-up, and
  what a sandbox protects against.
---

# Sandboxes

A sandbox is a machine at a provider where an agent's tools can run
instead of on this one. The model loop, the mailbox and every model
key stay in svarness; only the agent's tools and a copy of the
repository go in. The contract and the providers are in
[packages/sandbox](../packages/sandbox/src/types.ts).

An agent is started in a sandbox with `agent_spawn` and a provider id
as its `workspace`; how it goes in and how its changes come back are
on [agents](agents.md#sandboxes). This page covers the providers,
keys, settings and clean-up.

## Providers

Listed in
[packages/sandbox/src/providers/index.ts](../packages/sandbox/src/providers/index.ts).
Both are called over their HTTP APIs with `fetch`, no SDK.

| Provider               | id             | Key                                | Image setting | Size setting | Network                   |
| ---------------------- | -------------- | ---------------------------------- | ------------- | ------------ | ------------------------- |
| Docker Cloud Sandboxes | `docker-cloud` | `<Docker ID>:<access token>`       | image         | yes          | Open only                 |
| Daytona                | `daytona`      | API key from the Daytona dashboard | snapshot      | no           | Open, None, Allowed sites |

- Docker Cloud needs a Docker Agentic Platform subscription and an
  access token made with Cloud Sandboxes access. Docker stops a
  sandbox at Sandbox longest life, or 24 hours, by itself
  ([providers/docker-cloud/](../packages/sandbox/src/providers/docker-cloud/index.ts)).
- Daytona bills per second. svarness sends no size, so the snapshot's
  resources apply, and leaves Daytona's 15-minute idle stop on
  ([providers/daytona/](../packages/sandbox/src/providers/daytona/index.ts)).

## Keys: /sandbox

| Command                      | Does                                                                   |
| ---------------------------- | ---------------------------------------------------------------------- |
| `/sandbox`                   | Each provider: ready with its network, or why not; where keys are kept |
| `/sandbox key [provider]`    | Enter a provider's key; without a provider, pick one                   |
| `/sandbox forget <provider>` | Remove its stored key                                                  |
| `/sandbox clean`             | List this workspace's sandboxes and delete them (below)                |

- Keys are stored in `sandboxes.json` beside `auth.json`, with the
  same rules: folder 0700, file 0600, owned by you, not a symlink
  ([packages/sandbox/src/setup/keys.ts](../packages/sandbox/src/setup/keys.ts)).
  `/login` stays for model providers.
- A key is typed or pasted as dots and is not shown again. It goes
  only into the provider's own API requests, never into a sandbox, the
  conversation or an error message.
- While Mask secrets (F2) is on, stored sandbox keys in tool output
  are masked (see [guardrails](guardrails.md)).
- The browser twin has no `/sandbox`: keys are entered and sandboxes
  deleted in the terminal.

## Settings

Set in [settings](settings.md) (F2), the Sandbox rows; read by
[packages/sandbox/src/setup/](../packages/sandbox/src/setup/plan.ts).

- **Sandbox providers**: ids agents may use, comma-separated. Empty:
  every provider with a stored key. The offline `fake` provider is
  used only when named.
- **Sandbox images**: `provider=name` pairs, e.g.
  `daytona=my-snapshot, docker-cloud=node:22`. Docker Cloud has no
  default image of its own, so it is not offered until one is named;
  Daytona uses its own default snapshot when none is named. The image
  needs `git` and `tar`, because the hand-in commits inside the
  sandbox ([hand-in.ts](../packages/sandbox/src/hand-in.ts)):
  `node:22` has both, `node:22-alpine` and `oven/bun:1` have no `git`.
  Neither of the working images has `bun`.
- **Sandbox size**: CPUs and memory, for providers with a size.
- **Sandbox network**: Open is the provider's default access; None and
  Allowed sites (with **Sandbox sites**) only where the provider can
  keep them. A provider that cannot keep the setting is not offered.
- **Sandboxes at once**: the most open at the same time, across
  providers; one more fails to open with a message saying so. No cap
  (the default) leaves it to Agents at once.
- **Sandbox longest life**: a sandbox is stopped this long after it
  opens, by svarness for every provider
  ([setup/managed.ts](../packages/sandbox/src/setup/managed.ts)), and
  Docker Cloud is told it too. Provider default (the default): Docker
  Cloud stops a sandbox 24 hours after it starts, Daytona after 15
  idle minutes. Its files stay until it is deleted.

What the model is told lists only providers that are ready (a key,
allowed, able to keep the network setting, with an image where the
provider has no default of its own) and each one's network
([setup/describe.ts](../packages/sandbox/src/setup/describe.ts)).

## Clean-up

Each sandbox's name starts with an id of the workspace's path (eight
hex characters of its SHA-256), so the path itself is not sent
([setup/workspace.ts](../packages/sandbox/src/setup/workspace.ts)). At
start, when a key is stored, svarness lists this workspace's sandboxes
at each provider and, if there are any, opens a list: one at a time,
or all; Esc keeps them. `/sandbox clean` opens the same list and
reports providers it could not reach. Sandboxes of this session's
running agents are not listed, nor are those a running agent of
another svarness window is using: opening one writes a file named
after the sandbox with the process id into `sandbox-owners/` beside
the sandboxes folder
([setup/owners.ts](../packages/sandbox/src/setup/owners.ts)), removed
once its changes are back or the hand-back fails. Clean-up skips a
sandbox whose file names another running process, again just before it
hands one back. A file left by a process that ended names nothing
alive, so that sandbox is listed.

Choosing one brings its changes back before deleting it
(`recover_sandbox` in
[agent-workspace.ts](../packages/sandbox/src/agent-workspace.ts)):

- From the commit the agent started from
  (`refs/svarness/sandboxes/<sandbox>`) and the sandbox's baseline,
  its changes come back as `agents/<agent>`; then it is deleted.
- A sandbox whose changes already came back
  (`refs/svarness/returned/<sandbox>`) is deleted.
- Otherwise it is kept and the reason shown: the branch already
  exists, the provider failed, or there is no record of its start in
  this repository (a sandbox from another checkout). Delete such a
  sandbox at the provider if you do not need its changes.

## Cost

Providers bill for the time a sandbox runs. Each sandbox's open time
is measured when it stops or is deleted (`SandboxLimits` in
[setup/managed.ts](../packages/sandbox/src/setup/managed.ts)).
svarness adds it up per agent for the session it runs in, counting a
sandbox still open up to now, and `/usage` and `#/usage` end the
agent's line with it. It is kept in memory: a restart starts again,
and it is not stored with the session's usage.

## What a sandbox protects against

- **Your machine**: the agent's commands and file tools run at the
  provider, not here. It cannot read your home folder, other
  repositories, or the environment svarness runs with.
- **Your keys**: model keys and sandbox keys never enter the sandbox.
  The repository goes in without the files the secrets denylist
  matches
  ([packages/sandbox/src/hand-in.ts](../packages/sandbox/src/hand-in.ts),
  [guardrails](guardrails.md)).
- **Your checkout**: changes come back as a branch, `agents/<name>`,
  never straight into your files.

## What it does not protect against

- **The agent's network access**: with Open, it reaches what the
  provider allows, so it can send anything in the repository copy
  anywhere. Choose None or Allowed sites where the provider supports
  them.
- **The branch that comes back**: an agent in a sandbox is not
  reviewed per action, in either edit mode. Its branch is unreviewed
  until you review it; merge it only after reading the diff.
- **Secrets the denylist does not match**: a key in a file the
  denylist does not name goes into the sandbox with the repository.
- **The provider**: the repository copy is on the provider's machines,
  under its terms.
