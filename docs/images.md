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
  images no longer fails.
- Resize images (default Off) sends a readable image unchanged if both
  sides are at most 2000 pixels and its base64 data is under 4.5 MiB.
  Otherwise it re-encodes the image as PNG or JPEG, reducing the
  dimensions as needed to fit both
  [limits](../packages/domain/src/limits.ts). If resizing fails, the
  model gets a note instead. The result is reused on later requests
  ([images/index.ts](../packages/model/src/images/index.ts),
  [images/resize.ts](../packages/model/src/images/resize.ts)).
- Rewinding to a message puts its images back as chips (images kept
  without data are left out): `restore_attachments` in
  [packages/app/src/composer/attachments.ts](../packages/app/src/composer/attachments.ts).
- Sessions keep images up to 1 MB. A larger one is saved as name, type
  and size, and replayed to the model as `[image omitted: name]`.
- The demo (`svarness --demo`) answers an image with its type, size
  and dimensions. Its "Images" step puts `images/sample.png` in the
  workspace to attach.

Source:
[packages/app/src/composer/attachments.ts](../packages/app/src/composer/attachments.ts),
`user_content` in
[packages/model/src/protocol.ts](../packages/model/src/protocol.ts).
