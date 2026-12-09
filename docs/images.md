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
- An extension tool, such as an MCP server's, may send images back to
  the model. They are not shown in the transcript, and a model that
  takes no images gets a placeholder instead of failing.
- Settings (F2), checked at each request, change what is sent; the
  conversation keeps the originals. Block images (default Off) sends
  no images, attached or returned by a tool: each becomes
  `[Image not sent: images are blocked.]`, and a model that takes no
  images no longer fails. Resize images (default Off) fits each image
  to 2000 by 2000 pixels and 4.5 MB with Pi's `resizeImage`, once per
  image; one that cannot be fitted becomes a note. Pi's equivalents
  are `images.blockImages` and `images.autoResize`, but autoResize is
  On by default there and Off here, which keeps sending images at full
  size
  ([packages/model/src/images.ts](../packages/model/src/images.ts)).
- The model's own file tools follow the guardrails page.
- Rewinding to a message puts its images back as chips (images kept
  without data are left out): `restore_attachments` in
  [apps/terminal/src/attachments.ts](../apps/terminal/src/attachments.ts).
- Sessions keep images up to 1 MB. A larger one is saved as name, type
  and size, and replayed to the model as `[image omitted: name]`.
- The browser twin attaches images by drop or paste, with thumbnails
  in the composer and transcript. Same types and 5 MB limit, at most 4
  per message, checked again by the server
  ([apps/web/src/client/attach.ts](../apps/web/src/client/attach.ts),
  [apps/web/src/wire.ts](../apps/web/src/wire.ts)).
- The demo (`svarness --demo`) answers an image with its type, size
  and dimensions. Its "Images" step puts `images/sample.png` in the
  workspace to attach.

Source:
[apps/terminal/src/attachments.ts](../apps/terminal/src/attachments.ts),
`user_content` in
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts).
