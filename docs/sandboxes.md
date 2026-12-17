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
repository go in. The
[provider contract](../packages/domain/src/extension-sandbox.ts) also
lets an extension
[add a provider](custom-extensions.md#add-a-sandbox-provider).

Turning off Sandboxes in [F2 → Extensions](settings.md#extensions)
does not delete remote sandboxes. Use [`/sandbox clean`](#clean-up)
before disabling the extension.

An agent is started in a sandbox with `agent_spawn` and a provider id
as its `workspace`; the result says where the agent works, so one that
stayed on this machine is visible. How it goes in and how its changes
come back are on [agents](agents.md#sandboxes). This page covers the
providers, keys, settings and clean-up.

## Providers

The [sandbox package](../extensions/sandbox/README.md) combines
[Docker Cloud](../extensions/sandbox/src/providers/docker-cloud/entry.ts)
and [Daytona](../extensions/sandbox/src/providers/daytona/entry.ts)
with
[registered providers](custom-extensions.md#add-a-sandbox-provider).
The two built-in providers load on demand and use HTTP APIs without an
SDK. Extension providers have no `/sandbox key`. Name their IDs in
[Sandbox providers](#settings) to use them, including for
[clean-up](#clean-up). Check their isolation before use: the extension
itself runs on your machine.

| Provider               | id             | Key                                | Image setting | Size setting | Network                   |
| ---------------------- | -------------- | ---------------------------------- | ------------- | ------------ | ------------------------- |
| Docker Cloud Sandboxes | `docker-cloud` | `<Docker ID>:<access token>`       | image         | yes          | Open, None, Allowed sites |
| Daytona                | `daytona`      | API key from the Daytona dashboard | snapshot      | no           | Open, None, Allowed sites |

- Docker Cloud needs a Docker Agentic Platform subscription and an
  access token made with Cloud Sandboxes access. Docker stops a
  sandbox at Sandbox longest life, or 24 hours, by itself
  ([providers/docker-cloud/](../extensions/sandbox/src/providers/docker-cloud/index.ts)).
- Docker Cloud keeps None and Allowed sites as a `denyAll` network
  policy sent when a sandbox is created
  ([network_policies](../extensions/sandbox/src/providers/docker-cloud/sandboxes.ts)).
  Open sends none, so the Docker account's own default applies. A
  policy is set only on create, and a spawn stops before it when a
  sandbox of that name already exists
  ([open_sandbox_workspace](../extensions/sandbox/src/agent-workspace.ts)),
  so a sandbox is never reused with an older network.
- Daytona bills per second. svarness sends no size, so the snapshot's
  resources apply, and leaves Daytona's 15-minute idle stop on
  ([providers/daytona/](../extensions/sandbox/src/providers/daytona/index.ts)).

## Keys: /sandbox

[Command handler](../extensions/sandbox/src/commands.ts).

| Command                      | Does                                                                                                 |
| ---------------------------- | ---------------------------------------------------------------------------------------------------- |
| `/sandbox`                   | Each provider: ready with its network and image, or why not; each image's probe; where keys are kept |
| `/sandbox key [provider]`    | Enter a provider's key; without a provider, pick one                                                 |
| `/sandbox forget <provider>` | Remove its stored key                                                                                |
| `/sandbox clean`             | List this workspace's sandboxes and delete them (below)                                              |
| `/sandbox probe`             | Probe every listed image now, in the background (image probe)                                        |

- [Sandboxes](../extensions/sandbox/src/setup/keys.ts) stores keys in
  `sandboxes.json` beside `auth.json`. Checking status does not create
  the file. The
  [private file helper](../packages/app/src/extensions/credentials.ts)
  checks ownership and rejects symlinks. On POSIX the folder is 0700
  and the file is 0600. The
  [log redactor](../packages/app/src/observe.ts) reads stored keys
  even with Sandboxes disabled. `/login` stays for model providers.
- A key is typed or pasted as dots and is not shown again. It goes
  only into the provider's own API requests, never into a sandbox, the
  conversation or an error message.

## Settings

Set in [settings](settings.md) (F2): the Sandbox row opens a panel of
these, titled Settings · Sandbox, and Esc goes back to F2. Read by
[extensions/sandbox/src/setup/](../extensions/sandbox/src/setup/plan.ts).

- **Sandbox providers**: ids agents may use, comma-separated. Empty:
  every provider with a stored key. An id that is not a provider is
  ignored, and `/sandbox` names it
  ([setup/plan.ts](../extensions/sandbox/src/setup/plan.ts)).
- **Sandbox images**: `provider=name` entries, comma separated, for
  example `daytona=my-snapshot, docker-cloud=node:22`. Name a provider
  again to list another image for it
  (`docker-cloud=node:22, docker-cloud=node:20`). Empty: Docker Cloud
  has no default image, so it is not offered; Daytona uses its own
  default snapshot. Which image a sandbox starts from is chosen by the
  probe (below).
- **Sandbox probe**: when to probe the listed images: Off, On change
  (the default), Daily, Weekly.
- **Sandbox size**: CPUs and memory, for providers with a size.
- **Sandbox network**: Open is the provider's default access; None and
  Allowed sites (with **Sandbox sites**) only where the provider can
  keep them. A provider that cannot keep the setting is not offered. A
  site the provider cannot keep fails the open with a message, never a
  wider network. Daytona takes its `domainAllowList` format, such as
  `*.npmjs.org`; Docker Cloud takes only host names such as
  `example.com`, so a wildcard, port, scheme, path, IP address or CIDR
  is refused there. Each allowed host is exact: `github.com` does not
  allow `api.github.com`, `codeload.github.com` or
  `objects.githubusercontent.com`, so a `git clone` or a git
  dependency needs those listed too. Docker Cloud lowercases and trims
  the list and drops repeats. A provider that cannot keep the list is
  skipped, with the reason shown in `/sandbox` and the F2 Sandbox
  panel, and the model is not offered it
  ([setup/plan.ts](../extensions/sandbox/src/setup/plan.ts)).
- Under None or Allowed sites the hand-in and the returned branch
  upload and download through the provider's file channel and run
  `git` and `tar` inside the sandbox, none of which reaches the
  network ([hand-in.ts](../extensions/sandbox/src/hand-in.ts)). What
  the agent cannot do is anything that fetches: `pnpm install`,
  `git clone` or `curl` under None, and the same for every site not in
  the list under Allowed sites, so list the registry the project
  installs from.
- **Sandboxes at once**: the most open at the same time, across
  providers; one more fails to open with a message saying so. No cap
  (the default) leaves it to Agents at once.
- **Sandbox user files**: Off (the default) copies nothing outside the
  repository, and the prompt names none of it: the project's own
  skills and instruction files are named by their paths in the
  sandbox, the text of your instruction files outside the repository
  is given without a path, and your own skills are left out. On copies
  the skills and instruction files outside the repository that an
  agent's prompt names into each new sandbox (below), which sends
  those files, and any secret in them, to the provider. The
  coordinator's note for the agent then lists what was copied by item
  and how many files and folders were left out.
- **Sandbox longest life**: a sandbox is stopped this long after it
  opens, by svarness for every provider
  ([setup/managed.ts](../extensions/sandbox/src/setup/managed.ts)),
  and Docker Cloud is told it too. Provider default (the default):
  Docker Cloud stops a sandbox 24 hours after it starts, Daytona after
  15 idle minutes. Its files stay until it is deleted.

Daytona's list of sandboxes can lag behind a create or delete, so
svarness checks a Daytona sandbox by name (whether a name is taken,
and each sandbox `/sandbox clean` offers) and does not trust the list
alone.

The `agent_spawn` workspace description lists each ready provider and
its network. For a configured image it gives the probe contents or
says the image was not probed; it omits the provider's default image.
It recommends the providers for untrusted code or their network
policy. Extension tools and push or deploy steps stay on the host. The
returned branch is
[landed as a pull request or a merge question](agents.md#landing-a-branch)
([setup/describe.ts](../extensions/sandbox/src/setup/describe.ts)).

## Image probe

The hand-in runs `git` and `tar` inside the sandbox
([hand-in.ts](../extensions/sandbox/src/hand-in.ts)), so an image
without either cannot be used. A probe opens a throwaway sandbox from
the image (network None on every provider that can keep it, else its
default), runs one read-only `sh` script that lists the system,
languages with versions, package managers, tools and Python modules,
and deletes the sandbox
([probe/run.ts](../extensions/sandbox/src/probe/run.ts),
[probe/script.ts](../extensions/sandbox/src/probe/script.ts)). The
provider bills the sandbox for the seconds it runs.

- Results are kept in `sandbox-probes.json` beside `sandboxes.json`,
  by provider and image, with the time, the contents line, the
  required tools missing and any error
  ([probe/results.ts](../extensions/sandbox/src/probe/results.ts)).
  The provider's key is recorded only as a short hash, to see it
  changed.
- Which image is used
  ([setup/plan.ts](../extensions/sandbox/src/setup/plan.ts)): the
  first listed image that passed; if none has, the first one not
  probed yet; never one that failed. A provider whose listed images
  all failed is skipped, with each image's reason in `/sandbox`. An
  image that is not probed yet is used, so Sandbox probe Off never
  blocks a spawn; the model and the agent are told it was not probed.
- When it runs: at start and when Sandbox images, Sandbox providers,
  Sandbox probe or a provider's key change, in the background, for the
  images that are due. On change: an image never probed, or its
  provider's key changed since. Daily and Weekly also when the last
  probe is that old. Off: only `/sandbox probe`.
- Probes run only for providers the settings allow, with a stored key
  if the provider requires one.
- A probe's sandbox is given a life of the probe's time plus two
  minutes, so it stops even if deleting it fails. When the delete
  fails, the result carries a note saying so, shown beside the image.
  `/sandbox clean` also lists sandboxes named `svarness-probe-*` at
  each provider with a key and each selected extension provider. It
  deletes them without bringing anything back, as they hold no work.
  It skips them while this session is probing; another window's
  running probe would be deleted too.
- The model is told what the image in use has, and the agent's
  workspace notes say so too, so neither assumes a tool the image
  lacks.
- Results show per image in the Sandbox panel (F2) and in `/sandbox`:
  passed with its contents line, or why it is not used.

## Git history

The sandbox's repository has the history of your repository, so
`git log`, `git blame` and `git diff main...HEAD` work there
([hand-in-history.ts](../extensions/sandbox/src/hand-in-history.ts)).
The hand-in makes a `git bundle` of HEAD and the default branch (from
`origin/HEAD`, else `main` or `master`, local or `origin`'s copy),
uploads it over the file channel, and creates the repository from it,
checked out at your HEAD. No remote and no credential go in: the agent
cannot push or fetch. Your uncommitted and untracked changes go in on
top, as before, and are one commit, `svarness baseline`, a child of
your HEAD; with no changes the baseline is HEAD. Hand-back still diffs
against the baseline and returns one commit.

The history is withheld, and the repository goes in as a new one with
a single `svarness baseline` commit, when:

- the repository's objects take over four times the cap, which is not
  bundled to find out; or the bundle is over 32 MiB (4 MiB on a
  provider without upload, which moves 48 KB a command). This
  repository's 770 commits are 8.8 MB, uploaded in 7 s (Daytona) to 20
  s (Docker Cloud);
- the checkout is a shallow clone, or git cannot make the bundle.

The agent's notes say which. Other cases:

- a detached HEAD: the history goes in at that commit, on no branch;
- HEAD on the default branch: only that branch goes in;
- no default branch here: HEAD's history only, and the notes do not
  name one;
- no commits yet: the hand-in refuses, as a branch needs a commit to
  hand back onto;
- submodules and Git LFS: not broken, and the notes say what is
  missing (a submodule's files; LFS contents, as the history holds
  pointers).

## Clean-up

Each sandbox's name starts with an id of the workspace's path (eight
hex characters of its SHA-256), so the path itself is not sent
([setup/workspace.ts](../extensions/sandbox/src/setup/workspace.ts)).
At startup and on `/reload`, the
[recovery prompt](../extensions/sandbox/src/registration.ts) shows
only sandboxes in this workspace labelled with the current session ID
at creation. The Left-over sandbox prompt setting (F2 Approvals) turns
that prompt off.

[`/sandbox clean`](../extensions/sandbox/src/clean.ts) lists leftovers
across workspace sessions, including sandboxes without a session label
and the image probes described above. If the list is empty, it reports
providers it could not reach. Esc leaves the selection untouched. Once
recovery starts, Esc closes the progress panel but does not cancel it.

Sandboxes of this session's running agents are not listed, nor are
those a running agent of another svarness window is using: opening one
writes a file named after the sandbox with the process id into
`sandbox-owners/` beside the sandboxes folder
([setup/owners.ts](../extensions/sandbox/src/setup/owners.ts)),
removed once its changes are back or the hand-back fails. Clean-up
skips a sandbox whose file names another running process, again just
before it hands one back. A file left by a process that ended names
nothing alive, so that sandbox is listed.

Choosing one brings its changes back before deleting it
(`recover_sandbox` in
[agent-workspace.ts](../extensions/sandbox/src/agent-workspace.ts)):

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
[setup/managed.ts](../extensions/sandbox/src/setup/managed.ts)).
svarness adds it up per agent for the session it runs in, counting a
sandbox still open up to now. `/usage` shows this time at the end of
the agent's line. It is kept in memory: a restart starts again, and it
is not stored with the session's usage.

## What a sandbox protects against

- **Your machine**: the agent's commands and file tools run at the
  provider, not here. Relative paths start in the sandbox repository.
  Absolute paths, `~/` and symlinks can reach other files in the
  sandbox, not files on your machine
  ([paths.ts](../packages/app/src/agent/sandbox/paths.ts),
  [files.ts](../extensions/sandbox/src/files.ts)). Only changes in the
  repository can come back on the branch
  ([hand-back.ts](../extensions/sandbox/src/hand-back.ts)).
- **Your keys**: model keys and sandbox keys never enter the sandbox.
  The repository goes in as it is, so a secret in a file of it goes in
  too
  ([extensions/sandbox/src/hand-in.ts](../extensions/sandbox/src/hand-in.ts)).
- **Your files outside the repository**: with Sandbox user files
  turned on, the skills and instruction files the agent's prompt names
  that are not in the repository (`~/.agents`, `AGENTS.md` in folders
  above it) are copied in under `.svarness-user/` after the hand-in
  ([user-context.ts](../extensions/sandbox/src/user-context.ts)). A
  symlink is followed to a regular file or folder. Files over 1 MiB (8
  MiB in all), hard-linked files, devices and links that lead nowhere
  are left out and counted. Only a file that arrived is named in the
  prompt. The sandbox's git ignores the folder, and the hand-back
  drops it on this machine whatever the agent did there
  ([hand-back.ts](../extensions/sandbox/src/hand-back.ts)), so it
  never comes back on the agent's branch. The role file's text is in
  the prompt; the file is not copied.
- **Your git identity**: commits are by you. The hand-in copies your
  `git config user.name` and `user.email`, and nothing else of your
  git config, into the sandbox's repository, so a commit the agent
  makes there, and the commit its changes come back as, carry them
  ([packages/local/src/git-identity.ts](../packages/local/src/git-identity.ts)).
  With either unset, `svarness` or `svarness@localhost` fills in and
  the agent's notes say so.
- **Your checkout**: changes come back as a branch, `agents/<name>`,
  never straight into your files.

## What it does not protect against

- **The agent's network access**: with Open, it reaches what the
  provider allows, so it can send anything in the repository copy
  anywhere. Choose None or Allowed sites where the provider supports
  them.
- **The branch that comes back**: an agent in a sandbox runs its
  actions at once. Its branch is unreviewed until you review it; merge
  it only after reading the diff.
- **Secrets in the repository**: a key in a file of the repository
  goes into the sandbox with it, and into its history unless that is
  withheld.
- **Your files outside the repository**: with Sandbox user files
  turned on, they go to the provider as well. A secret inside a skill
  folder (a `config.json` holding a key) is copied.
- **The provider**: the repository copy is on the provider's machines,
  under its terms.
