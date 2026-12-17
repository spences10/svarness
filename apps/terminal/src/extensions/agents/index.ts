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

type RecordedTeam = {
	team: Team;
	saves: ReturnType<typeof create_agent_sessions>;
};

export class TeamSlot {
	#bound?: Team;
	#teams = new Map<string, RecordedTeam>();
	#current?: () => RecordedTeam | undefined;
	peers?: ReturnType<typeof connect_session_peers>;

	get team() {
		return this.#current?.()?.team ?? this.#bound;
	}

	get saves() {
		const selected = this.#current?.();

		if (!selected) return;

		return {
			...selected.saves,
			saved_status: (id: string, name: string) => {
				for (const { saves } of this.#teams.values()) {
					const status = saves.saved_status(id, name);

					if (status) return status;
				}
			},
		};
	}

	attach(
		services: Pick<AppServices, 'current_session' | 'session_signal'>,
	) {
		const listen = () => {
			const signal = services.session_signal?.();

			if (!signal || signal.aborted) return;
			const id = services.current_session();
			signal.addEventListener(
				'abort',
				() => {
					this.#teams.get(id)?.team.detach();
					listen();
				},
				{ once: true },
			);
		};

		listen();
	}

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

		this.dispose();
		this.models = models.describe;
		this.#current = () => {
			const id = record.session();

			if (!id) return;
			const prior = this.#teams.get(id);

			if (prior) return prior;

			const session = () => id;

			const saves = create_agent_sessions(
				{ ...record, session },
				(name) => team.agent(name),
			);

			const team: Team = new Team({
				parent,
				coordinator,
				current: () => record.session() === id,
				mail_history: saves.mail_history,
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
			});

			const selected = { team, saves };
			this.#teams.set(id, selected);

			return selected;
		};
	}

	connect(...args: Parameters<typeof connect_session_peers>) {
		this.peers = connect_session_peers(...args);

		return this.peers.close;
	}

	live_sandboxes() {
		const names = this.#bound?.live_sandboxes() ?? new Set<string>();

		for (const { team } of this.#teams.values())
			for (const name of team.live_sandboxes()) names.add(name);

		return names;
	}

	tools() {
		const team = this.team;

		return [
			...(team ? coordinator_tools(team, this.models) : []),
			...(this.peers?.tools() ?? []),
		];
	}

	models?: () => string;

	bind(options: TeamOptions, models?: () => string) {
		this.dispose();
		this.#bound = new Team(options);
		this.models = models;
	}

	dispose() {
		this.#current = undefined;
		this.#bound?.dispose();
		this.#bound = undefined;

		for (const { team } of this.#teams.values()) team.dispose();
		this.#teams.clear();
	}
}

export function agents_registration(slot: TeamSlot | undefined) {
	return (api: ExtensionApi) => {
		api.register_tool_source(
			team_tool_names,
			() => slot?.tools() ?? [],
		);
		api.on_dispose(() => slot?.dispose());
		api.register_command({
			...command_info(agent_commands[0]),
			run(args, ctx) {
				const name = agent_argument(args);

				ctx.after_command(() => ctx.ui.open_agents(name));
			},
		});
	};
}
