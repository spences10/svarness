import type { SavedModel } from '@svarness/history';
import type { TeamOptions } from './ports.ts';
import {
	create_agent_sessions,
	type AgentRecording,
} from './sessions.ts';
import type { team_models } from './team-models.ts';

type AgentSaves = ReturnType<typeof create_agent_sessions>;

type RecordedTeamOptions = ReturnType<
	NonNullable<TeamOptions['children']>
>;

// Each coordinator has its own namespace for child names and mail IDs.
export function recorded_host(
	record: AgentRecording,
	find: Parameters<typeof create_agent_sessions>[1],
	models: ReturnType<typeof team_models>,
	defaults?: SavedModel,
) {
	const saves = create_agent_sessions(record, find);
	const children = new Map<string, AgentSaves>();

	const options: RecordedTeamOptions = {
		mail_history: saves.mail_history,
		models: () => models.describe(defaults),
		model_for: saves.model_for((agent, session) =>
			models.model_for(agent, session, defaults),
		),
		on_turn_end(agent) {
			saves.turn_ended(agent.name);
			// A worker can finish before its parent's first saved turn.
			children.get(agent.name)?.saved_coordinator();
		},
		children(name, lookup) {
			const id = saves.session_of(name);

			const child = recorded_host(
				{ ...record, session: () => id },
				lookup,
				models,
				saves.selection_of(name),
			);

			children.set(name, child.saves);

			return child.options;
		},
	};

	return {
		options,
		saves: {
			...saves,
			saved_coordinator() {
				saves.saved_coordinator();

				for (const child of children.values())
					child.saved_coordinator();
			},
			saved_status(id: string, name: string) {
				const direct = saves.saved_status(id, name);

				if (direct) return direct;

				for (const child of children.values()) {
					const status = child.saved_status(id, name);

					if (status) return status;
				}

				return undefined;
			},
		},
	};
}
