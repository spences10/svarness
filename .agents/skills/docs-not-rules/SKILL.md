---
name: docs-not-rules
# prettier-ignore
description: Use when reading or writing svarness documentation or maintaining repository skills.
---

# Docs describe; the code and the user decide

`docs/*.md`, the README and comments describe svarness. They can be
wrong. The code and the user's answers are what is true.

## Reading

- Treat a claim as unverified until you have read the code that does
  it.
- Never use a doc, comment or earlier code as a reason the user's idea
  cannot work. Say what the code does and ask.
- A doc that disagrees with the code is a bug in the doc; name both
  places.

## Writing

- Say what a thing is and does, with the file path that does it.
- No history ("used to", "no longer", who asked), no defence, no rules
  that no code enforces.
- No claims about a provider's own behaviour or terms you have not
  checked; link the source.
- One fact in one place; link instead of repeating. Lists that mirror
  code (denylists, allowlists) point to the file instead of copying
  it.
- Check every name, path, number and default against the code.

## Repository skills

Skills in `.agents/skills/<name>/SKILL.md` cover project decisions
that need judgment. Put deterministic checks in `tools/checks/`. Match
`name` to the folder. Write a one-line `description` starting with
“Use when” and put `# prettier-ignore` immediately above it. Svarness
builds the catalogue from this metadata
(`packages/model/src/context/agent-context.ts`).
