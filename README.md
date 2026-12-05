# Svelte terminal harness

**What the experiment established:** a Svelte component can own state, handle a mouse click or keypress, and update part of a terminal screen without a browser. The same UI can host a real Pi coding session: it shows file reads and renders Markdown as Pi streams its answer. This is a standalone project next to `../my-pi`, not a Pi extension or a replacement agent loop.

## Run it

```sh
cd ~/repos/svelte-terminal-harness
pnpm install
pnpm start
```

Use Bun as the runtime and pnpm as the package manager. The live mode uses your existing Pi model settings and credentials; a live prompt can incur provider charges. **There is no separate build step.** After changing the source, quit and restart the app.

| Mode          | What to try                                                 | What happens                                                                                                                              |
| ------------- | ----------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------- |
| `pnpm start`  | `Read src/Counter.svelte and explain how the button works.` | Pi reads the file, the transcript reports the read, and the answer streams in. Ask a follow-up in the same session.                       |
| `pnpm start`  | `Show src/main.ts in a fenced TypeScript block.`            | The Markdown renderer uses the fence language to highlight the code. Ask for `README.md` as Markdown to see the heading hierarchy.        |
| `pnpm replay` | Submit any prompt.                                          | A local fixture streams a reply and an expandable edit preview. No Pi session or credentials are needed; the diff does not change a file. |

### Controls and feedback

- **Enter** submits from the prompt. **Shift+Enter** inserts a newline if your terminal reports it separately from Enter. You can draft the next prompt while a reply streams; submitting is disabled until the current turn finishes.
- **PgUp / PgDn** scroll the transcript without moving focus out of the prompt. At the bottom it follows new output; scroll up to keep reading older lines. The prompt stays available when you resize.
- **Click `[ +1 ]`** to see Svelte component state update independently of the agent. **Tab** switches focus between the prompt and button; **Space** or **Enter** activates the focused button.
- **F2** expands or collapses the edit preview in **replay mode**. **Ctrl+C** exits either mode.
- A submitted prompt gets a shaded block rather than a `You:` label. Read activity shows the file path and whether the read succeeded. An animated spinner fills the wait before the first nonblank answer text; the Markdown reply then takes its place without an `Assistant:` label. Errors appear in the transcript.

## How one turn works

1. [`src/main.ts`](src/main.ts) chooses live or replay mode and mounts [`src/App.svelte`](src/App.svelte). The Pi SDK is imported only in live mode.
2. In live mode, [`src/pi.ts`](src/pi.ts) creates one in-memory Pi session for the process. On each prompt it subscribes to Pi events, forwards text deltas and read start/finish events, and unsubscribes when the turn ends. Read events share a tool-call ID so completion updates the right status line. The session is disposed when the UI closes.
3. `App.svelte` owns the transcript, draft input, scroll position behaviour, and shared Markdown theme. It updates the active turn as events arrive. [`Spinner.svelte`](src/Spinner.svelte) owns the waiting animation; [`Counter.svelte`](src/Counter.svelte) owns the interactive button. Neither needs to know anything about Pi.
4. In replay mode, [`src/replay.ts`](src/replay.ts) supplies text and edit data instead. [`EditResult.svelte`](src/EditResult.svelte) turns that fixture into a terminal diff. **Seeing a diff in replay is not evidence of live edit support.**

### What “read-only” means

The SDK registers and activates **only `read`**. This is enforced by tool selection, not just by telling the model to avoid writes. The resource loader does not discover extensions, MCP tools, skills, prompt templates, or project instructions. There is no shell, editor, or write tool. Conversation history lasts until exit; the app does not save a session to resume later.

**This is not a filesystem sandbox.** Relative paths start at the process working directory, but reads are not confined to it. File contents read by the agent can be sent to your configured model. Use replay for UI work that should not contact a provider.

## Why these choices

- **Svelte + OpenTUI:** Svelte handles state and component updates; `opentui-svelte` maps elements such as `box`, `textarea`, `markdown`, and `diff` to terminal widgets. The counter is a styled, focusable terminal box, not an HTML button. The terminal draws character cells, so layout and colour come from renderer attributes, not browser CSS.
- **Bun rather than a build pipeline:** [`bunfig.toml`](bunfig.toml) preloads the adapter for both the app and tests. [`svelte.config.js`](svelte.config.js) selects the experimental custom renderer. This lets Bun run the TypeScript entry point directly. Vite+ was considered but wasn't needed for this experiment. The working Svelte, adapter, and Pi SDK versions are pinned in [`package.json`](package.json).
- **Native streaming Markdown:** OpenTUI already handles partial Markdown and finalizes it when a turn ends. The theme uses level-specific heading scopes and Tree-sitter token colours for fenced code. For `const greeting: string = "hello";` in a `ts` fence, the rendered keyword is purple, the type blue, and the string literal green. MDsveX streaming and Twinkleplop grammars were considered, not installed. If more grammar coverage becomes important, OpenTUI's `renderBlock` hook is a place to experiment without replacing the transcript renderer.

## Verification and handoff

```sh
pnpm check  # Svelte and TypeScript diagnostics
pnpm test   # offline; no model call
```

[`tests/harness.test.ts`](tests/harness.test.ts) drives keyboard and mouse events through OpenTUI's test renderer. It checks waiting-to-streaming transitions, read status and provider errors, Markdown split across chunks, actual foreground colours in captured terminal cells, counter interaction, and keeping a draft and scroll position while output arrives and the terminal resizes. [`tests/pi.test.ts`](tests/pi.test.ts) checks both the registered and active SDK tool lists.

A live smoke test during the experiment confirmed that Pi read `src/Counter.svelte` and streamed an answer. The offline tests exercise the UI and tool configuration without repeating that provider call. To continue, use **replay** for layout and interaction changes, **`src/pi.ts`** for agent integration, and the live prompt above to check the full path. Live writes, session persistence, and performance over very long conversations have not been established by this prototype.

**Upstream references:** [Svelte custom renderers](https://svelte.dev/docs/svelte/custom-renderers) · [OpenTUI Svelte adapter](https://github.com/paoloricciuti/opentui-svelte/tree/main/packages/opentui-svelte) · [OpenTUI Markdown](https://opentui.com/docs/components/markdown) · [MDsveX highlighting](https://mdsvex.pngwn.at/docs/reference/highlighting) · [Twinkleplop](https://github.com/pngwn/twinkleplop)
