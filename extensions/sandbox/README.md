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

## Settings

Open F2 → Extension settings → Sandbox to choose providers, images,
size, network, allowed sites, concurrency and lifetime. Sandbox user
files defaults to Off. Turning it on sends your skills and instruction
files outside the repository to the provider, including any secrets in
them. The host supplies the file list.

Sandbox probe defaults to On change. At startup and after a provider,
image, schedule or key change, the extension checks which images are
due. Probes can incur charges. Off leaves probing to `/sandbox probe`.
The panel shows each image's result. Left-over sandbox prompt controls
recovery at startup in interactive sessions.

The extension registers
[these fields](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/setup/preferences.ts)
when the host advertises `settings_groups`. Existing choices carry
over. On older hosts the built-in Sandbox panel and recovery choice
apply.

## Providers

The [entry](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/registration.ts) registers `/sandbox` and a workspace
manager through `api.register_sandbox_manager`. The manager combines
[Docker Cloud and Daytona](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/providers/index.ts) with providers from
`api.sandbox_providers()`.

## Provider keys

[Key storage](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/setup/keys.ts)
keeps one private `sandboxes.json` file. `/sandbox key` and
`/sandbox forget` change only the named provider under `keys`. A
non-string entry does not hide other providers' keys from
`/sandbox clean`. If the JSON or key map is invalid, repair the file
before saving or removing keys.

The entry declares `keys.*` to the host for log masking, including
when the extension is disabled or removed. Hosts without private file
redaction support use their own masking rules. Key changes use the
host's locked update when available.

## Testing

The tests use temporary Git repositories, mocked HTTP and a
[local provider](https://github.com/spences10/svarness/blob/main/extensions/sandbox/src/testing/offline-provider.ts) that does not isolate
commands. Use `/sandbox` with an empty configuration to check provider
status. Image probes with real keys can incur provider charges.
See [Sandboxes](https://github.com/spences10/svarness/blob/main/docs/sandboxes.md).

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
