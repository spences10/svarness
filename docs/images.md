---
title: Image attachments
description: Attach images to a message by dragging or pasting a path.
---

# Image attachments

Drag a file into the terminal, paste its path, or type it. Accepted
forms: absolute, `~/`, relative to the workspace, quoted, escaped
spaces, `file://` URL.

- A path becomes a chip `[Image #1]` only if the file exists, is a
  regular file, is `.png`, `.jpg`, `.jpeg`, `.gif` or `.webp`, is at
  most 5 MB, and its first bytes match that type. Otherwise it stays
  text.
- Chips are listed above the composer as
  `[Image #1] name.png · 214 KB`. Backspace right after a chip removes
  it.
- On Enter the images go to the model with the message. A model that
  does not take images fails with "This model does not accept images".
- The model's own file tools stay inside the workspace.
- Sessions keep images up to 1 MB. A larger one is saved as name, type
  and size, and replayed to the model as `[image omitted: name]`.
- The browser twin shows `[Image #n] name` under a message but cannot
  attach images.
- The demo (`svarness --demo`) answers an image with its type, size
  and dimensions.

Source:
[apps/terminal/src/attachments.ts](../apps/terminal/src/attachments.ts),
`user_content` in
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts).
