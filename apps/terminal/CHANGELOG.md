# svarness

## 0.5.0

### Minor Changes

- d186b65: Agents' file changes and commands wait in the review panel,
  labelled with the agent's name.
- ae198dd: Agents can run in a sandbox; their changes come back on
  branch agents/<name>.
- d8cd257: The model can start background agents with agent_spawn and
  hear back through a team mailbox.
- 3074293: An agents panel under the composer, in the terminal and the
  browser, opens each agent's conversation live; /agents lists them.
- c3ec8a3: When a worktree agent finishes, review its branch diff and
  merge, keep or discard it; the coordinator is told.
- f6b479b: The model's codemode scripts can call the tools of
  connected MCP servers.
- ee7ccde: Resuming a session lists its agents as ended in the agents
  panel, and opens their saved transcripts read-only.
- 43fe892: In ask mode, MCP tool calls wait for review like shell
  commands, unless the server marks the tool read-only.
- 96e1734: `/mcp enable` and `/mcp disable` save the choice in
  mcp.json, keeping the file's other content and indentation.
- fc67639: MCP servers take Pi's `exposure` and `toolExposure` to
  declare, hide or keep tools for codemode.
- 51dde5b: An MCP tool's image results go to the model as images, not
  as a placeholder line.
- 168fecc: Sign in to remote MCP servers with OAuth, and reconnect,
  enable, disable, log in or out with /mcp.
- cb57f16: MCP servers that offer resources get list_mcp_resources,
  list_mcp_resource_templates and read_mcp_resource tools.
- b1b487a: Connect to MCP servers from the terminal app and use their
  tools; /mcp lists them.
- 7081fcc: Settings (F2) has an MCP servers panel that turns each
  server on or off, and typing filters the rows.
- cd19b9e: Record each tool call's arguments, result and errors, and
  each model request, in the local database.
- 706bf84: Add /observability to show tool and request totals,
  per-tool timings and recent failures in the terminal.
- bf11fe7: Show overview, session and tool views of the observability
  log in the browser twin at #/observability.
- fc1131e: Project trust: asked once per folder, a trusted
  .svarness/mcp.json may add MCP servers; /trust, --approve,
  --no-approve.
- c91976b: Sandbox settings get their own panel in F2, and each listed
  sandbox image is probed for what it has, git and tar required.
- 8f9dc8e: `/sandbox` stores Docker Cloud and Daytona keys, F2 has
  sandbox settings, and leftover sandboxes are offered for deletion at
  start.
- 0f1fad7: Show a session trace in the browser twin: each prompt's
  requests and tool calls on a timeline, with failures.

### Patch Changes

- 9d3fbdc: An agent's spawn result says where it works — this machine,
  a worktree, or a sandbox provider — and why to pick a sandbox.
- 4e8300d: Search of earlier sessions covers agents' sessions and
  names the agent in each hit.
- fd5f613: Each agent has a session of its own, saved when its turn
  ends, with its requests and tool calls logged under it. `/usage` and
  `#/usage` include a session's agents, a line each.
- 3c3607d: A Daytona command that reaches its timeout reports a
  timeout instead of failing the call.
- 619107b: Daytona sandboxes open and list again: a reply's null
  fields read as nothing.
- 6e33dd0: The browser twin's dictation title uses the terminal's
  words, "Listening · Esc cancels", after its volume bar.
- ffa6998: Tell the coordinator when an agent's checkout closes: the
  branch and its diffstat, or that the sandbox was kept and
  `/sandbox clean` retries.
- 9fbc214: Show the model why a read or list call failed (not found,
  directory, refused path, too large), so it can pick the right path.
- a596e34: /sandbox clean skips sandboxes another window's agents use;
  /usage shows each agent's sandbox time.
- c5ffd2a: A sandbox provider with no image of its own, Docker Cloud,
  is not offered until Sandbox images (F2) names one.
- 6d2f4ed: The settings panel scrolls with the selection, so its title
  stays visible in short terminals.
- 830c5ac: Wait for other svarness sessions writing the shared
  database instead of failing with "database is locked".
- fe8f2c9: Show the model why a codemode run or a create_view call
  failed, so it can fix the call.
- b05a181: The terminal and the browser twin take the words they both
  show from one place, so they stay the same.

## 0.4.0

### Minor Changes

- ee98e77: The model can offer a list to choose from (`ask_user`),
  answered in the terminal or the browser twin; Esc dismisses it.
- e6ba98e: Name a session from its first exchange with one short model
  request; turn it off with Name sessions in F2.
- 3f2377d: Coding rules in the guardrails files stop a matching
  command or edit and tell the model why.
- 7fb76c5: Older turns are summarised when the context fills up, or
  with `/compact`, shown as a card in both screens.
- 9357750: Show the session's name at the right of the composer's top
  border, in the terminal and the browser twin.
- 3ef9f89: Show how full the model's context is in the footer, and
  what fills it in /context.
- 26bd574: The guardrails policy lives in files: a shipped default,
  your own and the project's; /guardrails shows it.
- edf931b: The model gets language-server diagnostics, hover,
  definitions, references and symbols, and changed files are checked
  at turn end.
- 99d3591: Mask likely secrets and your stored keys in tool output
  before the model reads it; Mask secrets in F2.
- 4bbc003: Offer the prompt you are most likely to send next as ghost
  text in the composer. It is asked once when a turn settles with
  nothing queued, shown in the composer's placeholder in the terminal
  and over the textarea in the browser twin, and taken with Tab. Tab
  fills the composer and never sends, so Enter still sends as usual.
  It is off by default, because each suggestion is an extra billed
  request; `/suggest on` or F2 turns it on, and `/suggest` alone shows
  which way it is set.
- dc5ea9e: New Shell review level, Review destructive: auto mode
  reviews only commands that may destroy work Git cannot restore.
- aa3ac18: `/name` names a session, and a name is kept by every later
  save instead of being re-derived from the first message.
- e67fbae: The model can search earlier sessions in the workspace, and
  `/resume` opens the session list like `/history`.
- 7dfdf87: Count next-prompt suggestion requests in /usage, listed as
  side requests, apart from each reply's own usage.
- 11c4b5a: The terminal tab and the browser tab show the session name
  and project, with a spinner while working, `◉` while something waits
  for you, and `○` when idle. Tab title, Title spinner and Spinner
  speed are in settings (F2).
- da08205: Dictate into the composer with /talk or by holding Space,
  through Deepgram or any OpenAI-compatible speech endpoint.
- e5ba4da: The browser twin dictates too: hold Space, using the
  terminal's /talk provider and key.
- 82efc3e: Show a running turn's elapsed time in the composer title
  and status line, and how long each reply took.

### Patch Changes

- 7bbf205: Collapse command output to one line in the terminal; click
  it or press Ctrl+O to expand.
- beeb30b: Leave one empty row between the transcript and the composer
  in the terminal.
- 2814033: The published package.json no longer lists the bundled
  @svarness/* workspace packages.
- 24899f9: Picker lists no longer shift sideways when the selection
  moves.
- bb9213a: Add an Off choice to Tool rounds per turn, so unattended
  sessions never pause at the round limit.
- e3e8c01: Steer a running reply with Ctrl+Enter instead of Alt+Enter;
  Enter still queues. Alt+Enter keeps working in the terminal.
- 1481900: Put the caret after the text Tab takes from the next-prompt
  suggestion. It was landing at the start of the composer, so typing
  carried on before the suggestion instead of after it. Both the
  terminal and the browser twin now place it past the text.
- 5c0d317: `/tools` now opens with every built-in tool the model can
  call.
- ab34bc6: The browser twin's composer matches the terminal: status on
  the left of its border, the session name on the right, keys
  underneath; Esc, Shift+Tab and Ctrl+Z work there too.
- 71d1432: On long replies the browser twin's transcript scrolls by
  itself, keeping the input in view with room around it.
- e8e4ae2: The browser twin follows streaming output again, and Page
  Up/Down, Ctrl+Home and Ctrl+End scroll the transcript as in the
  terminal.
- 0020e9a: The browser twin uses the full window width, with pinned
  widgets in a column beside the conversation, as in the terminal.

## 0.3.0

### Minor Changes

- ec2247c: Load AGENTS.md, CLAUDE.md and agent skills into the prompt
  like Pi, with /skills and /context.
- c114a35: Type while the model replies: Enter queues, Alt+Enter
  steers into the turn, safe commands run at once.
- 76ac35e: A long turn pauses at its tool round limit (F2,
  default 100) and asks to continue.

### Patch Changes

- e39cf5c: Bring the offline demo tour up to date with pins, thinking,
  images, guardrails, shell commands and providers.
- 5961a61: Build the /tools help and settings hints from the current
  review rules and defaults.
- ca2153c: Show model names grouped by provider in the /model picker
  and header, with a thinking marker.
- 268234f: Share one resize listener, log process warnings off screen,
  and truncate the header model label.
- accf9d7: Show shell command durations like other durations, as 4.2s
  instead of 4.2 s.
- c6c73a4: Limit a terminal message to four images, like the browser
  twin, and say when extra paths are left as text.
- 3fb263a: The browser twin drops its Steer button: Alt+Enter steers,
  as in the terminal.
- ad6c0fd: Pinned file widgets and diffs now keep indentation,
  truncate long lines, and highlight syntax by file extension.

## 0.2.0

### Minor Changes

- 98587e4: Use any pi-ai provider: /login stores API keys, /model
  picks provider, model and thinking level
- 8ae672a: The model can run shell commands; they follow the edit
  mode, with optional Always review.

### Patch Changes

- b2ae52d: Attach images in the browser twin by drop, paste or upload,
  with thumbnails in the transcript.
- 2c5d3f5: Read files anywhere except a configurable secrets denylist;
  writes outside the workspace always need review.
- 685e55f: Teach the model svarness's own features with bundled docs,
  a capabilities note and a docs tool.
- 8ae672a: edit_file and write_file descriptions now match the Outside
  writes setting.
- d5ff2c6: Pin widgets to a column, strip or browser panel so they
  stay visible while the conversation scrolls.
- b5b2346: Restore attached images when rewinding or branching, so the
  draft can be sent again as is.
- dab326c: Draw shrunk markdown tables as one joined grid with inline
  styling kept in cells.
- f968ec9: File links in replies open, shrunk tables keep their
  borders, and a jump-to-bottom pill appears when scrolled up.
- a100a2d: Fix terminal markdown: shrink wide tables, colour streaming
  code lines, align task list text.
- 34cb182: Show "Waiting for reasoning…" while thinking, keep the
  provider's default reasoning summary, and stop header clicks from
  copying text.
- 67ec0da: Show the model's thinking in a collapsible block with
  elapsed time, in the terminal and browser.
- a9b917f: Request reasoning summaries, render them as markdown, click
  to expand Thinking, and pin widgets from replies.
- 2ca2704: Accept short /watch source names, Tab-complete them and
  their arguments, and draw bar charts without a dark sliver.
- 3cf6d9f: Remove the browser twin Send button and add a Jump to
  bottom pill while the composer stays pinned.

## 0.1.1

### Patch Changes

- 69a5e02: Add image attachments: drag or paste an image path into the
  composer to send it.

## 0.1.0

### Minor Changes

- ef4586c: First release: Svelte coding harness with live components,
  widgets, model-written views, undo and browser twin.
