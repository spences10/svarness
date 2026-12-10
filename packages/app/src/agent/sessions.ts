import type { ChatMessage, ChatModel } from '@svarness/core';
import { observe_model } from '@svarness/observability';
import type { Agent, ModelFor } from '@svarness/team';
import { randomUUID } from 'node:crypto';
import {
	save_telemetry,
	snapshot_messages,
	type SessionStores,
} from '../session-services.svelte.ts';

// What agents of a session are recorded with.
export type AgentRecording = {
	stores: SessionStores;
	workspace: string;
	// The coordinator's session now; undefined before the app has one.
	session: () => string | undefined;
};

// The agents of one team as sessions of their own: each has an id, its
// requests and tool calls are logged under it, and its transcript and
// telemetry are saved when a turn ends, linked to the coordinator's
// session. A coordinator session that is not saved yet (it saves when its
// own turn ends, and agents finish during it) holds the agents back until
// it is.
export function create_agent_sessions(
	{ stores, workspace, session }: AgentRecording,
	// The team's agents, by name.
	find: (name: string) => Agent | undefined,
) {
	const entries = new Map<
		string,
		{ id: string; coordinator?: string }
	>();

	// What each agent's telemetry was last saved from.
	const saved = new Map<string, ChatMessage[]>();
	const waiting = new Set<string>();

	const entry = (name: string) => {
		let found = entries.get(name);

		if (!found)
			entries.set(
				name,
				(found = { id: randomUUID(), coordinator: session() }),
			);

		return found;
	};

	function save(name: string) {
		const agent = find(name);
		const chat = agent?.conversation;
		const found = entry(name);
		const { id } = found;
		const coordinator = (found.coordinator ??= session());

		if (!chat || !coordinator) return false;

		try {
			const messages = snapshot_messages(chat);

			stores.history.save_agent(
				workspace,
				coordinator,
				id,
				name,
				messages,
				agent?.call,
			);
			save_telemetry(
				stores.telemetry,
				workspace,
				id,
				saved.get(name) ?? [],
				messages,
			);
			saved.set(name, messages);

			return true;
		} catch {
			// The coordinator is not saved yet; tried again when it is.
			return false;
		}
	}

	// The coordinator's session was saved: save the agents that waited.
	const saved_coordinator = () => {
		for (const name of waiting) if (save(name)) waiting.delete(name);
	};

	return {
		// The agents' models, each recorded under the agent's own session.
		model_for:
			(
				open: (
					agent: Parameters<ModelFor>[0],
					session: () => string,
				) => ChatModel,
			): ModelFor =>
			(agent) =>
				observe_model(
					open(agent, () => entry(agent.name).id),
					stores,
					{
						workspace,
						session: () => entry(agent.name).id,
						messages: () =>
							find(agent.name)?.conversation.messages ?? [],
					},
				),
		// An agent's turn has ended.
		turn_ended(name: string) {
			waiting.add(name);
			saved_coordinator();
		},
		saved_coordinator,
		saved_status: (id: string, name: string) =>
			entries.get(name)?.id === id ? find(name)?.status : undefined,
		// The session an agent is saved as.
		session_of: (name: string) => entry(name).id,
	};
}
