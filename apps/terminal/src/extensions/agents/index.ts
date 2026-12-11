import { connect_session_peers } from '@svarness/app/extensions/agents/session-peers';
import type { AppServices } from '@svarness/app/services';
import {
	coordinator_tool_names,
	coordinator_tools,
	Team,
	type TeamOptions,
} from '@svarness/team';
import type { Extension } from '../extension.ts';

// The session's team, made once the coordinator's conversation exists.
export class TeamSlot {
	team?: Team;
	peers?: ReturnType<typeof connect_session_peers>;

	connect(workspace: string, services: AppServices) {
		this.peers = connect_session_peers(workspace, services);

		return this.peers.close;
	}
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
	owns_tool: (name) => coordinator_tool_names.has(name),
	tools: (slot) => [
		...(slot?.team ? coordinator_tools(slot.team, slot.models) : []),
		...(slot?.peers?.tools() ?? []),
	],
	mount: (_host, slot) => ({ dispose: () => slot?.team?.dispose() }),
	// The page lists the team and opens an agent's conversation; its
	// half is client/extensions/agents (keys) and client/agents-panel.svelte.
	web: {
		part: (slot) => ({ id: 'agents', agents: () => slot?.team }),
	},
};
