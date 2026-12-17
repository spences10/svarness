# Sandbox manager package

The [entry](src/registration.ts) registers `/sandbox` and a workspace
manager through `api.register_sandbox_manager`. The manager combines
[Docker Cloud and Daytona](src/providers/index.ts) with providers from
`api.sandbox_providers()`. It uses the host's private file helper for
`sandboxes.json`.

The tests use temporary Git repositories, mocked HTTP and a
[local provider](src/testing/offline-provider.ts) that does not isolate
commands. Use `/sandbox` with an empty configuration to check provider
status. Image probes with real keys can incur provider charges.
See [Sandboxes](../../docs/sandboxes.md).

[Build and test with the packed CLI](../README.md)
