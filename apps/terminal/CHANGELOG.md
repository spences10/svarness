# svarness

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
