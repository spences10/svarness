---
title: Project context and skills
description:
  How svarness loads AGENTS.md, CLAUDE.md and agent skills like Pi,
  how the model loads a skill, and the /skills and /context commands.
---

# Project context and skills

svarness loads project instructions and skills the way Pi does, with
Pi's own loaders (`loadProjectContextFiles`, `loadSkillsFromDir`,
`formatSkillsForPrompt` from `@earendil-works/pi-coding-agent`). Code:
[packages/model/src/agent-context.ts](../packages/model/src/agent-context.ts).
Files are read from disk by svarness, not by the model's file tools,
so the secrets denylist does not apply; only the locations below are
read. They are read again at each reply, so edits count at once.

## Where it reads

| What          | Project                                                                                | User                      |
| ------------- | -------------------------------------------------------------------------------------- | ------------------------- |
| Context files | `AGENTS.md` (then `CLAUDE.md`) in the workspace and each parent folder up to your home | `~/.agents/` (same names) |
| Skills        | `<workspace>/.agents/skills/<name>/SKILL.md`                                           | `~/.agents/skills`        |

- In one folder `AGENTS.override.md` wins over `AGENTS.md`, which wins
  over `CLAUDE.md`. Parents above home are not read.
- A project skill replaces a user skill of the same name.
- A skill needs a `description` in its frontmatter; `name` defaults to
  its folder. `disable-model-invocation: true` hides it from the
  model.

## What the model gets

- Context files go into the system prompt as
  `<project_instructions path="...">`, as in Pi.
- Skills are listed as `<available_skills>` with name, description and
  location (Pi's format). The bodies stay out of the prompt.
- The model loads a skill by reading the `SKILL.md` path from the list
  with its `read` tool, as in Pi. `read` takes absolute and `~/`
  paths, and the secrets denylist has no entry for `.agents`. Like Pi,
  the skill list is left out when the model has no `read` tool.
- Reading a listed `SKILL.md` makes the reply show a "Skill loaded"
  marker, in the terminal and in `/web`. `/skills` marks the skills
  loaded this session from those markers.

Differences from Pi: svarness reads `.agents/` folders, not `.pi/`;
the user context file is `~/.agents/AGENTS.md`; there is no
`/skill:name` command yet; the marker, `/skills` and `/context` are
svarness's own.

## Commands and setting

- `/skills` lists the skills found, their source, and which ones the
  model loaded this session.
- `/context` shows what fills the model's context, largest first, then
  lists the context files in the prompt, with sizes. See
  [Usage and telemetry](usage.md) for the breakdown.
- Both only read state, so they run while a reply is streaming.
- Project context (F2): Off stops the workspace's `AGENTS.md`, parent
  files and `.agents/skills` from loading; your `~/.agents` files
  still do. Default On.
- The offline demo has no project context; both commands say so.
