# @svarness/collaboration

## 0.2.0

### Minor Changes

- 5e6987d: Room members can now read shared plans, assign tasks and report
  verified results from chat.
- 650ec09: Follow live room threads and member presence, and post updates without
  notifying anyone.
- 7d8624b: Import existing room history into package storage. Back up the
  collaboration configuration directory alongside the session database.
- e06949c: See task owners, delivery status and review updates alongside member
  availability in the room channel.
- ddccd8e: Create rooms and invite live sessions or agents from chat without
  switching your selected room.
- 141b48b: Follow each room task and expand reports to inspect shared files,
  check results and linked decisions.
- c1dbc1b: See when a linked worker starts, finishes, fails or stops in the
  room’s task thread.
- c22366b: Set room goals, open questions and revise decisions from chat,
  notifying affected task owners.

### Patch Changes

- 5f3aee1: Peer messages and room assignments keep sender and task details
  without adding approval instructions.
- fb12fdf: Peers can act on delegated tasks without repeated confirmation while
  respecting your original instructions.

## 0.1.0

### Minor Changes

- a543b93: Install this extension separately with `svarness install` and run
  `/reload` to use it in an open session.
