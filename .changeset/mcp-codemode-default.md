---
'@svarness/mcp': minor
---

Reach MCP tools from codemode by default, so their definitions are no
longer sent with every request. Set `"exposure": "direct"` on a server
to declare its tools as before, for example when they return images.
