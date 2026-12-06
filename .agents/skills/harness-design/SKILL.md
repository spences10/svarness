---
name: harness-design
# prettier-ignore
description: Use when proposing or changing a svarness feature, tool, approval step, command, key, setting or security policy, to keep the harness simple and the user's decisions visible.
---

# Designing harness features

## Start from the basics

- A harness is: context, model, tool call, result back into context.
  Add only what serves that loop.
- The model does what the user asks. Do not add approval gates for
  actions the user asked for; scope limits belong in the tool.
- svarness is an agent tool; do not block the model. Every tool
  follows the edit mode: auto runs, ask reviews the exact action
  shown. Stricter review is an option the user turns on.
- Compare with Pi (`../my-pi`, `@earendil-works/pi-*`) before
  inventing a behaviour, and reuse pi's packages where they fit.

## Decisions are the user's

- Do not carry a restriction forward from earlier code without a
  stated reason. When asked why something exists, say whether it was a
  recorded decision (issue, PR, commit) or an assumption.
- Stricter safety (extra review, denylists) is a policy the user
  selects. Put lists and defaults in configuration, not code; a
  project file may only tighten what the user allows.
- Settings, docs and what the model is told must agree. If a setting
  can turn a review off, tool descriptions must not say it always
  happens.
- Subscription sign-ins only for providers whose terms allow
  third-party harnesses; API keys always work.
- Ask before choosing a default that changes friction or safety; offer
  a recommendation.

## Naming and interaction

- Use terms coding-agent users already know (`@` for files, not
  `/target`). Features go behind slash commands with Tab completion,
  not F-keys; settings stay on F2.
- Every command, key and setting gets a page or entry in `docs/` (the
  docs-coverage test enforces commands only).
- Input should not be blocked while the model works; prefer queueing
  and safe mid-turn commands.
- Measure before choosing between options (benchmarks with medians,
  offline work only).
