---
'svarness': patch
---

Mask stored keys in the activity log when they appear as hex or inside
the base64 of a larger text, such as `user:key` or a `.env` file.
