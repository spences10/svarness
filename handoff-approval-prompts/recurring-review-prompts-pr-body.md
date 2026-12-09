F2 → Approvals groups Edit mode, Outside writes in Auto, Shell review,
and Finished branch prompt in the terminal and browser twin. Defaults
and existing shortcuts are unchanged.

- Outside writes in Auto proposes a diff to the user’s existing
  `review_outside` policy. Ask still reviews writes; a project that
  requires review locks the setting. Policy-file changes always need
  approval.
- Turning off Finished branch prompt leaves a completed worktree or
  sandbox branch untouched. Its agent view still offers manual review,
  and Git can list and diff the branch after the session closes.

Verification on `754c3e1`: build, formatting, deterministic checks,
TypeScript, and Svelte checks passed. The settings were exercised at
narrow and wide terminal and browser widths. The full check stopped at
the sandbox linter panic (#256). The full test suite had one
five-second eval timeout (#257); the same test passed in isolation
with a thirty-second timeout.
