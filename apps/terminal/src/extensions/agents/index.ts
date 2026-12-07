import {
	coordinator_tools,
	Team,
	type TeamOptions,
} from '@svarness/team';
import type { Extension } from '../extension';

// The session's team, made once the coordinator's conversation exists.
export class TeamSlot {
	team?: Team;
	// Which models agent_spawn may choose, for its description.
	models?: () => string;

	bind(options: TeamOptions, models?: () => string) {
		this.team?.dispose();
		this.team = new Team(options);
		this.models = models;
	}
}

// The coordinator's agent tools: agents run in the background as their
// own conversations and report through the team's mailbox (docs/agents.md).
export const agents: Extension<TeamSlot> = {
	id: 'agents',
	commands: [],
	start: () => new TeamSlot(),
	tools: (slot) =>
		slot?.team ? coordinator_tools(slot.team, slot.models) : [],
	mount: (_host, slot) => ({ dispose: () => slot?.team?.dispose() }),
	web: {
		terminal_only:
			'it has no screen of its own: tool calls, their results and the messages agents send are text in the reply, which both screens show',
	},
};
