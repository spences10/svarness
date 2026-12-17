# @svarness/talk

[![built with Vite+](https://img.shields.io/badge/built%20with-Vite+-646CFF?logo=vite&logoColor=white)](https://viteplus.dev)
[![tested with Vitest](https://img.shields.io/badge/tested%20with-Vitest-6E9F18?logo=vitest&logoColor=white)](https://vitest.dev)
[![npm version](https://img.shields.io/npm/v/@svarness/talk?color=CB3837&logo=npm&logoColor=white)](https://www.npmjs.com/package/@svarness/talk)
[![license: MIT](https://img.shields.io/badge/license-MIT-blue)](https://github.com/spences10/svarness/blob/main/LICENSE)

[![svarness: a terminal coding agent built with Svelte and OpenTUI](https://raw.githubusercontent.com/spences10/svarness/main/assets/readme-hero.png)](https://svarness.com)

Hold Space to dictate into the svarness composer. Edit the transcript
before sending it. Talk does not send the recording to the chat model.

## Install

```sh
svarness install npm:@svarness/talk
```

In an open session, run `/reload`, then `/extensions` to check the installation.

## Dictation

Run `/talk setup` to configure dictation. Use `/talk status` to check
your settings without recording. See [Talk](https://github.com/spences10/svarness/blob/main/docs/talk.md) for setup and shortcuts.

The package builds [commands.ts](https://github.com/spences10/svarness/blob/main/extensions/talk/src/commands.ts) into the
JavaScript entry in `svarness.extensions`. It uses `api.config_dir`
and `api.helpers.private_file` for the existing `talk.json`. The host
[redactor](https://github.com/spences10/svarness/blob/main/packages/app/src/extensions/credentials.ts) masks
stored provider keys even if Talk is disabled or absent.

[Dictation](https://github.com/spences10/svarness/blob/main/extensions/talk/src/dictation.ts) uses the composer, meter, key, blur and
status APIs. It inserts text into the draft. It does not send a voice
note to the chat model. Disposal cancels the recording.

The provider tests use local servers.

[Build and test with the packed CLI](https://github.com/spences10/svarness/blob/main/extensions/README.md)
