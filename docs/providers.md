---
title: Providers, login and model choice
description:
  /login, /logout, /model, stored credentials and environment keys.
---

# Providers and login

Live mode works with any provider in pi-ai's catalogue.

- `/login`: store an API key, or sign in where the provider offers a
  sign-in svarness supports (marked "Sign in"; others are "Paste a
  key"). Keys are masked as you type and never shown or logged. Panel:
  [apps/terminal/src/login-panel.svelte](../apps/terminal/src/login-panel.svelte).
- `/logout`: pick a stored credential to remove, or
  `/logout <provider>`. Environment keys are not stored; unset them in
  your shell.
- `/model`: pick a provider and model from those with credentials.
  Like Provider, Model and Thinking in F2, the choice belongs to the
  current session. Resuming restores it, and branching copies it. The
  terminal and its browser twin share that session.
- `/model default` or F2 → Model → Save as default: save this
  session’s provider, model and thinking level for new sessions. Other
  open sessions keep their own selection. Sessions saved before model
  choices were recorded start with the default on first resume.
- A provider's API key environment variable (for example
  `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) also works, for CI and
  scripts.
- `SVARNESS_MODEL=provider/model` overrides the saved choice.

Prompt cache: each request of a session (replies, names, suggestions,
summaries; an agent uses its own session id) carries the session id
and the Prompt cache setting's length (Off, 5 minutes, 1 hour) in Pi's
stream options. Pi uses them as OpenAI's `prompt_cache_key` and the
Codex session header; Anthropic-style providers use the length for
their cache breakpoints. Off sends neither.

Credentials live in `$XDG_CONFIG_HOME/svarness/auth.json` (default
`~/.config`). The directory is 0700 and the file 0600, fixed on every
start; a symlinked or foreign-owned file is refused. Login, logout and
OAuth refresh share an `auth.json.lock` directory. Each write replaces
`auth.json` atomically. If the file cannot be opened at startup,
environment keys still work.

Stored API keys can reference `$NAME` or `${NAME}`. A key starting
with `!` runs the rest as a shell command at request time and uses its
output. Use `$!` for a literal leading `!` and `$$` for a literal `$`.

Sign-ins are offered only where the provider allows third-party tools
(see `allowed_subscription_sign_ins`).

Source:
[packages/model/src/access.ts](../packages/model/src/access.ts),
[packages/model/src/auth-file.ts](../packages/model/src/auth-file.ts),
[packages/model/src/credentials.ts](../packages/model/src/credentials.ts),
[packages/model/src/index.ts](../packages/model/src/index.ts).
