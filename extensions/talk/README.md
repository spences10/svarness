# Talk extension

The package builds [commands.ts](src/commands.ts) into the
JavaScript entry in `svarness.extensions`. It uses `api.config_dir`
and `api.helpers.private_file` for the existing `talk.json`. The host
[redactor](../../packages/app/src/extensions/credentials.ts) masks
stored provider keys even if Talk is disabled or absent.

[Dictation](src/dictation.ts) uses the composer, meter, key, blur and
status APIs. It inserts text into the draft. It does not send a voice
note to the chat model. Disposal cancels the recording.

The provider tests use local servers. Run `/talk status` to check
registration without recording. See [Talk](../../docs/talk.md) for
setup and shortcuts.

[Build and test with the packed CLI](../README.md)
