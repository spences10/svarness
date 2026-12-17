# Sandbox manager package

The [entry](src/registration.ts) registers `/sandbox` and a workspace
manager through `api.register_sandbox_manager`. The manager combines
[Docker Cloud and Daytona](src/providers/index.ts) with providers from
`api.sandbox_providers()`. It uses the host's private file helper for
`sandboxes.json`. Existing F2 settings and the `sandbox` switch keep
their keys. The demo registers the command without a live manager.

## Check outside the repository

Copy `src/`, `package.json` and this README into an empty folder. With
Node 26.4 or newer, pnpm and Git, run:

```sh
pnpm install
pnpm test
pnpm run build
pnpm pack
```

Tests use temporary Git repositories, a local provider and mocked
HTTP. The [offline provider](src/testing/offline-provider.ts) runs
commands locally and is not an isolation boundary.

Install a compatible CLI in the parent directory for
`pnpm run check:api`. It needs public types for `SandboxManager`,
`SandboxRemote`, `git_identity`, `inside` and `fetch_no_idle_timeout`.
The package includes the entry and its lazy imports in `dist/`.

With a CLI that has no shipped Sandboxes copy, run
`svarness -e ./dist/registration.mjs`. Check `/extensions`, then
`/sandbox` and F2 → Sandbox. Use a fresh configuration with no keys
for offline checks. Running image probes with real keys can incur
provider charges.
