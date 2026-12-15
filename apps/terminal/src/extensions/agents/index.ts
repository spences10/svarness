import {
	create_agent_sessions,
	type AgentRecording,
} from '@svarness/app/agent/sessions';
import { agent_argument } from '@svarness/app/agent/slash';
import { team_models } from '@svarness/app/agent/team-models';
import { connect_session_peers } from '@svarness/app/extensions/agents/session-peers';
import {
	agent_commands,
	command_info,
} from '@svarness/app/extensions/commands';
import { command_options } from '@svarness/app/local-ports';
import { merge_asker } from '@svarness/app/merge-question';
import type { AppServices } from '@svarness/app/services';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import type { Questions } from '@svarness/ask-user';
import type { ExtensionApi } from '@svarness/domain/extension-api';
import {
	create_branch_lander,
	create_worktree_opener,
} from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import {
	coordinator_tools,
	Team,
	team_tool_names,
	type TeamOptions,
} from '@svarness/team';

// The session's team, made once the coordinator's conversation exists.
export class TeamSlot {
	team?: Team;
	peers?: ReturnType<typeof connect_session_peers>;
	saves?: ReturnType<typeof create_agent_sessions>;

	start(
		record: AgentRecording,
		session: {
			open: Parameters<typeof team_models>[0];
			settings: Settings;
			access: ModelAccess;
			questions: Questions;
			parent: TeamOptions['parent'];
			coordinator: TeamOptions['coordinator'];
			sandboxes: TeamOptions['sandboxes'];
		},
	) {
		const {
			open,
			settings,
			access,
			questions,
			parent,
			coordinator,
			sandboxes,
		} = session;

		const { workspace } = record;
		const models = team_models(open, settings, access);

		const saves = create_agent_sessions(record, (name) =>
			this.team?.agent(name),
		);

		this.saves = saves;
		this.bind(
			{
				parent,
				coordinator,
				model_for: saves.model_for(models.model_for),
				limit: () => Number(settings.agent_limit),
				open_workspace: create_worktree_opener(
					workspace,
					command_options(settings),
				),
				branches: create_branch_lander(workspace),
				branch_prompt: () => settings.branch_prompt === 'on',
				ask_merge: merge_asker(questions),
				sandboxes,
				on_turn_end: (agent) => saves.turn_ended(agent.name),
			},
			models.describe,
		);
	}

	connect(workspace: string, services: AppServices) {
		this.peers = connect_session_peers(workspace, services);

		return this.peers.close;
	}

	tools() {
		return [
			...(this.team ? coordinator_tools(this.team, this.models) : []),
			...(this.peers?.tools() ?? []),
		];
	}

	// Which models agent_spawn may choose, for its description.
	models?: () => string;

	bind(options: TeamOptions, models?: () => string) {
		this.team?.dispose();
		this.team = new Team(options);
		this.models = models;
	}
}

export function agents_registration(slot: TeamSlot | undefined) {
	return (api: ExtensionApi) => {
		api.register_tool_source(
			team_tool_names,
			() => slot?.tools() ?? [],
		);
		api.on_dispose(() => slot?.team?.dispose());
		api.register_command({
			...command_info(agent_commands[0]),
			run(args, ctx) {
				const name = agent_argument(args);

				// Clear the command before switching to another draft.
				ctx.after_command(() => ctx.ui.open_agents(name));
			},
		});
	};
}
