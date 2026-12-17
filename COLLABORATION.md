# Collaboration follow-ups

[Shared rooms](docs/agents.md#rooms) cover membership, saved posts,
replies and reconnecting by session ID. The
[@ picker](docs/mentions.md) also addresses a live session or agent
directly.

## Live room view

Show incoming posts and replies together without taking them out of
the normal delivery queue. Let people expand exchanges between agents
and see which questions await a decision. Keep the current coordinator
conversation and file mentions available outside the room.

## Shared decisions

Keep a plan with the goal, owners, dependencies and open questions.
Link changes to the person or agent and message that proposed them.
Show affected agents what changed and let the coordinator see which
work needs revisiting. Reading the plan need not start a model turn.

References: Maggie Appleton’s
[Collaborative AI Engineering](https://www.youtube.com/watch?v=ClWD8OEYgp8&t=433s)
for shared sessions and plans, and WerkerAI's
`packages/db/src/rooms/factory-rooms.ts` for routing replies.
