# @svarness/sandbox

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/sandbox?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/sandbox)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/spences10/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/spences10/svarness/main/assets/readme-hero.png)](https://svarness.com)

Run agent tools in Docker Cloud or Daytona sandboxes while the model
and its credentials stay on your machine. To start agents, also
install the [Agents extension](https://github.com/spences10/svarness/tree/main/extensions/agents).

## Install

```sh
svarness install npm:@svarness/sandbox
```

In an open session, run `/reload`, then `/extensions` to check the installation.

## Providers

The [entry](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/registration.ts) registers `/sandbox` and a workspace
manager through `api.register_sandbox_manager`. The manager combines
[Docker Cloud and Daytona](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/providers/index.ts) with providers from
`api.sandbox_providers()`. It uses the host's private file helper for
`sandboxes.json`.

The tests use temporary Git repositories, mocked HTTP and a
[local provider](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/testing/offline-provider.ts) that does not isolate
commands. Use `/sandbox` with an empty configuration to check provider
status. Image probes with real keys can incur provider charges.
See [Sandboxes](https://github.com/spences10/svarness/blob/main/docs/sandboxes.md).

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
