import {
	create_agent_sessions,
	type AgentRecording,
} from './sessions.ts';
import { team_models } from './team-models.ts';
import { connect_session_peers } from './session-peers.ts';
import { command_options } from '../local-ports.ts';
import { merge_asker } from '../merge-question.ts';
import type { AppServices } from '../services.ts';
import type { Settings } from '../settings/settings.svelte.ts';
import type { Questions } from '@svarness/ask-user';
import type { Conversation } from '@svarness/core';
import {
	create_branch_lander,
	create_worktree_opener,
} from '@svarness/local';
import type { ModelAccess } from '@svarness/model';
import { create_team } from './host.svelte.ts';
import type { TeamOptions } from './ports.ts';
import type {
	ExtensionAgentProvider,
	ExtensionAgentTeam as Team,
} from '@svarness/domain/extension-api';

type RecordedTeam = {
	team: Team;
	saves: ReturnType<typeof create_agent_sessions>;
};

export class TeamSlot {
	readonly #provider: ExtensionAgentProvider;

	constructor(provider: ExtensionAgentProvider) {
		this.#provider = provider;
	}
	#stop_listening?: () => void;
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
		this.#stop_listening?.();

		const listen = () => {
			const signal = services.session_signal?.();

			if (!signal || signal.aborted) return;
			const id = services.current_session();

			const switched = () => {
				this.#teams.get(id)?.team.detach();
				listen();
			};

			signal.addEventListener('abort', switched, { once: true });
			this.#stop_listening = () =>
				signal.removeEventListener('abort', switched);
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

		this.#reset_teams();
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

			const team: Team = create_team(this.#provider, {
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

	connect(chat: Conversation, services: AppServices) {
		const peers = connect_session_peers(
			chat,
			services,
			this.#provider,
		);

		this.peers = peers;

		return () => {
			if (this.peers !== peers) return;
			this.peers = undefined;
			peers.close();
		};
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
			...(team ? team.tools(this.models) : []),
			...(this.peers?.tools() ?? []),
		];
	}

	models?: () => string;

	bind(options: TeamOptions, models?: () => string) {
		this.#reset_teams();
		this.#bound = create_team(this.#provider, options);
		this.models = models;
	}

	dispose() {
		this.peers?.close();
		this.peers = undefined;
		this.#stop_listening?.();
		this.#stop_listening = undefined;
		this.#reset_teams();
	}

	#reset_teams() {
		this.#current = undefined;
		this.#bound?.dispose();
		this.#bound = undefined;

		for (const { team } of this.#teams.values()) team.dispose();
		this.#teams.clear();
	}
}
