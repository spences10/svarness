# @svarness/agents

## 0.2.0

### Minor Changes

- ba910d3: Complete live and saved agent names and edit concurrency and
  finished-branch preferences in F2.
- e62863a: Share a linked worker’s first turn status without sending its name,
  task or messages.
- e361c05: Let an agent message a designated live session directly while still
  reporting to its parent.
- 193901d: Use `/agent-tree` to follow live workers, inspect their tasks and see
  which lead started each one.
- 6328afa: Agents can delegate to their own workers and report findings back
  without joining a room.

### Patch Changes

- 77bce81: Long messages now identify the right mailbox. Switching sessions
  cancels a pending branch merge question.
- 5f3aee1: Peer messages and room assignments keep sender and task details
  without adding approval instructions.
- fb12fdf: Peers can act on delegated tasks without repeated confirmation while
  respecting your original instructions.

## 0.1.0

### Minor Changes

- a543b93: Install this extension separately with `svarness install` and run
  `/reload` to use it in an open session.
