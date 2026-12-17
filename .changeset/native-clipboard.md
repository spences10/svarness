---
'svarness': patch
---

Drag-to-copy and right-click paste now use OpenTUI’s native clipboard
instead of external commands. On WSL, copying avoids X11 writes.
