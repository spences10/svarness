# Language servers

The [entry](src/extension.ts) registers navigation and diagnostics
tools, checks changed files and stops servers on disposal. The
[report](src/report.ts) passes counts, details and warnings to
`api.helpers.diagnostics_report`. See [LSP](../../docs/lsp.md) for
server setup.

After building, `npm test` runs unit tests and an [offline CLI
test](test/cli.ts) with a [scripted provider](test/provider.ts) and
[fake language server](src/fake-server.ts). It checks the CLI without
LSP, with the built entry, and after disabling and re-enabling it.

[Build and test with the packed CLI](../README.md)
