---
title: Project context and skills
description:
  Where svarness finds project instructions and skills, how the model
  loads a skill, and the /skills and /context commands.
---

# Project context and skills

[Project context](../packages/model/src/agent-context.ts) is read from
disk at each reply. Turn Project context off in F2 to load only your
`~/.agents` files. The default is On. [Project trust](trust.md) does
not control these files.

## Where it reads

[Instructions](../packages/model/src/instruction-files.ts) come first
from `~/.agents/`, then from the workspace and its parents, outermost
first. The walk stops at your home folder, or at the filesystem root
for a workspace outside home.

- Each folder contributes the first readable file in this order:
  `AGENTS.override.md`, `AGENTS.md`, `AGENTS.MD`, `CLAUDE.md`,
  `CLAUDE.MD`.
- Links to the same file count once. In a nested Git worktree, the
  worktree's instructions replace a file of the same name in the main
  checkout.

[Skills](../packages/model/src/agent-skills.ts) come from
`~/.agents/skills/` and `<workspace>/.agents/skills/`. A project skill
replaces a user skill of the same name.

- A folder with `SKILL.md` is one skill. Its other files are not
  searched. Loose `.md` files directly in either skills folder also
  count if they have a description.
- Discovery follows links, skips hidden entries and `node_modules`,
  and reads `.gitignore`, `.ignore` and `.fdignore` inside the skills
  folders.
- The YAML frontmatter needs a nonempty `description`. The `name`
  defaults to the containing folder's name.
  `disable-model-invocation: true` hides the skill from the model.

## What the model gets

- Instructions go into the system prompt as
  `<project_instructions path="...">`.
- `<available_skills>` lists each visible skill's name, description
  and location, not its body. Without a `read` tool the model gets no
  list.
- The model loads a skill with `read`. Reading a listed file adds a
  "Skill loaded" marker to the reply. Expand
  [compact activity](settings.md#appearance) to see the names.
- [Sandbox paths](../packages/model/src/box-context.ts) point inside
  the sandbox. If an external file was not copied, instructions keep
  their text without a path and the skill list omits missing skills.

## Commands and setting

- `/skills` lists the skills found, their source, and which ones the
  model loaded this session.
- `/context` shows what fills the model's context, largest first, then
  lists the context files in the prompt, with sizes. See
  [Usage and telemetry](usage.md) for the breakdown.
- Both only read state, so they run while a reply is streaming.
- The offline demo has no project context; both commands say so.
