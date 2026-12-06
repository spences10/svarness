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
  Same as the Provider and Model settings (F2).
- A provider's API key environment variable (for example
  `OPENAI_API_KEY`, `ANTHROPIC_API_KEY`) also works, for CI and
  scripts.
- `SVARNESS_MODEL=provider/model` overrides the saved choice.

Credentials live in `$XDG_CONFIG_HOME/svarness/auth.json` (default
`~/.config`). The directory is 0700 and the file 0600, fixed on every
start; a symlinked or foreign-owned file is refused. The check command
does not receive them.

Sign-ins are offered only where the provider allows third-party tools
(see `allowed_subscription_sign_ins`).

Source:
[packages/model/src/access.ts](../packages/model/src/access.ts),
[packages/model/src/auth-file.ts](../packages/model/src/auth-file.ts),
[packages/model/src/index.ts](../packages/model/src/index.ts).
