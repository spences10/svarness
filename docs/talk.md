---
title: Talk
description:
  Voice input into the composer through a speech provider you choose.
---

# Talk

Dictate into the composer instead of typing. The Talk extension is on
by default, but dictation is off until `/talk setup`. To disable both
`/talk` and its shortcut, use
[F2 → Extensions](settings.md#extensions) and run `/reload`. The
offline demo does not load Talk.

Talk transcribes speech into an editable draft. Sending
[native audio](custom-extensions.md#send-native-audio) to the chat
model is an extension API, not a `/talk` mode.

- Hold Space for 300 ms to record; release to stop. A quick tap is
  still a space. Terminals with the kitty keyboard protocol report the
  release; in others, recording stops 180 ms after the key stops
  repeating.
- `/talk` starts recording without holding; Space or Enter stops it.
  Esc or losing composer focus cancels either way.
- Words go in at the caret, spaced from the text around them. Text
  that may still change is replaced in place; confirmed text stays.
  Edits you make to the text being dictated are kept. Nothing is sent:
  the draft waits for Enter.
- While recording, the cursor becomes a
  [volume bar](../apps/terminal/src/extensions/meter.ts): low and
  muted when quiet, taller and brighter as you speak.
- Audio is not written to disk.

| Command        | Does                                                     |
| -------------- | -------------------------------------------------------- |
| `/talk setup`  | Pick a provider, endpoint, model and key; turns Talk on  |
| `/talk on`     | Turn Talk on with the stored or environment key          |
| `/talk off`    | Turn Talk off; keys are kept                             |
| `/talk forget` | Turn Talk off and remove every stored key                |
| `/talk status` | State, provider, where audio goes, where the key is from |

## Providers

Each provider is an adapter for one wire protocol, in
[extensions/talk/src/providers](../extensions/talk/src/providers). Any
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
([extensions/talk/src/provider.ts](../extensions/talk/src/provider.ts))
and one line in the list in
[providers/index.ts](../extensions/talk/src/providers/index.ts).

## Keys

Keys typed in `/talk setup` are masked and stored in `talk.json`
beside `auth.json` (`$XDG_CONFIG_HOME/svarness`, default `~/.config`),
with the same rules: directory 0700, file 0600, not a symlink, owned
by you
([extensions/talk/src/store.ts](../extensions/talk/src/store.ts)). A
stored key is used before an environment key. `/talk status` names
where the key comes from and never shows it. The
[log redactor](../packages/app/src/extensions/credentials.ts) reads
stored provider keys even when Talk is disabled or absent.

## Recording

The terminal records with PipeWire's `pw-record` (mono, 16-bit, 16
kHz), so it needs Linux with PipeWire
([extensions/talk/src/recorder.ts](../extensions/talk/src/recorder.ts)).
It runs under coreutils' `stdbuf -o0` when that is installed, so audio
arrives every ~10 ms instead of every 128 ms.

[Package layout and offline verification](../extensions/talk/README.md).

Source: [Talk](../extensions/talk/src/talk.ts),
[dictation](../extensions/talk/src/dictation.ts),
[setup prompts](../extensions/talk/src/setup.ts) and
[command and key handlers](../extensions/talk/src/commands.ts).
