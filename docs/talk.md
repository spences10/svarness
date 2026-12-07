---
title: Talk
description:
  Voice input into the composer through a speech provider you choose.
---

# Talk

Dictate into the composer instead of typing. Off until `/talk setup`.

- Hold Space for 300 ms to record; release to stop. A quick tap is
  still a space. Terminals with the kitty keyboard protocol report the
  release; in others, recording stops 180 ms after the key stops
  repeating.
- `/talk` starts recording without holding; Space or Enter stops it.
  Esc cancels either way.
- Words go in at the caret, spaced from the text around them. Text
  that may still change is replaced in place; confirmed text stays.
  Edits you make to the text being dictated are kept. Nothing is sent:
  the draft waits for Enter.
- While recording, the cursor becomes a volume bar: low and muted when
  quiet, taller and brighter as you speak
  ([apps/terminal/src/extensions/talk/meter.ts](../apps/terminal/src/extensions/talk/meter.ts)).
- Audio is not written to disk.

| Command        | Does                                                     |
| -------------- | -------------------------------------------------------- |
| `/talk setup`  | Pick a provider, endpoint, model and key; turns Talk on  |
| `/talk on`     | Turn Talk on with the stored or environment key          |
| `/talk off`    | Turn Talk off; keys are kept                             |
| `/talk forget` | Turn Talk off and remove every stored key                |
| `/talk status` | State, provider, where audio goes, where the key is from |

## In the browser twin

The `/web` page dictates too, with the provider, key and on/off the
terminal set up:

- Hold Space in the composer; release or Enter ends it, Esc cancels.
  While Talk is ready the placeholder says "hold Space to dictate".
  The line above the composer shows Listening and a volume bar.
- The browser asks for the microphone the first time. The page streams
  the audio to the terminal over a socket on the same local port, and
  the terminal sends it to the provider, so the key never reaches the
  page
  ([apps/terminal/src/extensions/talk/web.ts](../apps/terminal/src/extensions/talk/web.ts),
  [apps/web/src/client/extensions/talk/](../apps/web/src/client/extensions/talk/index.ts)).
- Setup stays in the terminal (`/talk setup`, `/talk on`). While Talk
  is off or not set up, Space just types.

## Providers

Each provider is an adapter for one wire protocol, in
[packages/talk/src/providers](../packages/talk/src/providers). Any
service that speaks a protocol is reached by changing the endpoint in
`/talk setup`.

| Provider            | Protocol                                                 | Default endpoint, model                      | Environment key                           |
| ------------------- | -------------------------------------------------------- | -------------------------------------------- | ----------------------------------------- |
| `deepgram`          | Websocket, raw PCM, words as you speak                   | `wss://api.deepgram.com/v1/listen`, `nova-3` | `DEEPGRAM_API_KEY`                        |
| `openai-compatible` | One WAV upload to `/audio/transcriptions` after you stop | `https://api.openai.com/v1`, `whisper-1`     | `OPENAI_API_KEY`, only for api.openai.com |

`openai-compatible` also covers servers that copy OpenAI's endpoint,
for example Groq, LM Studio or a local `whisper.cpp` server. Its key
is optional; a `localhost` or `127.0.0.1` endpoint keeps audio on this
machine.

A new protocol is one file implementing `SpeechProvider`
([packages/talk/src/provider.ts](../packages/talk/src/provider.ts))
and one line in the list in
[providers/index.ts](../packages/talk/src/providers/index.ts).

## Keys

Keys typed in `/talk setup` are masked and stored in `talk.json`
beside `auth.json` (`$XDG_CONFIG_HOME/svarness`, default `~/.config`),
with the same rules: directory 0700, file 0600, not a symlink, owned
by you ([packages/talk/src/store.ts](../packages/talk/src/store.ts)).
A stored key is used before an environment key. `/talk status` names
where the key comes from and never shows it.

## Recording

The terminal records with PipeWire's `pw-record` (mono, 16-bit, 16
kHz), so it needs Linux with PipeWire
([packages/talk/src/recorder.ts](../packages/talk/src/recorder.ts)).
It runs under coreutils' `stdbuf -o0` when that is installed, so audio
arrives every ~10 ms instead of every 128 ms.

Source: [packages/talk/src/talk.ts](../packages/talk/src/talk.ts),
[apps/terminal/src/extensions/talk/dictation.svelte.ts](../apps/terminal/src/extensions/talk/dictation.svelte.ts),
[apps/terminal/src/extensions/talk/commands.ts](../apps/terminal/src/extensions/talk/commands.ts).
