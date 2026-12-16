import type { ChatMessage, ChatModel } from '@svarness/domain';
import type { SavedModel } from '@svarness/history';
import { observe_model } from '@svarness/observability';
import type { Agent, ModelFor } from '@svarness/team';
import { randomUUID } from 'node:crypto';
import {
	save_telemetry,
	snapshot_messages,
	type SessionStores,
} from '../session-services.svelte.ts';

export type AgentRecording = {
	stores: SessionStores;
	workspace: string;
	session: () => string | undefined;
};

type RecordedAgent = {
	id: string;
	coordinator?: string;
	selection?: SavedModel;
};

type OpenAgentModel = (
	agent: Parameters<ModelFor>[0],
	session: () => string,
) => { model: ChatModel; selection: SavedModel };

export function create_agent_sessions(
	{ stores, workspace, session }: AgentRecording,
	find: (name: string) => Agent | undefined,
) {
	const entries = new Map<string, RecordedAgent>();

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

			if (found.selection) {
				stores.history.selection.save(workspace, id, found.selection);
				delete found.selection;
			}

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
			return false;
		}
	}

	const saved_coordinator = () => {
		for (const name of waiting) if (save(name)) waiting.delete(name);
	};

	return {
		model_for:
			(open: OpenAgentModel): ModelFor =>
			(agent) => {
				const found = entry(agent.name);
				const session_id = () => found.id;
				const { model, selection } = open(agent, session_id);
				found.selection = selection;

				return observe_model(model, stores, {
					workspace,
					session: session_id,
					messages: () =>
						find(agent.name)?.conversation.messages ?? [],
				});
			},
		turn_ended(name: string) {
			waiting.add(name);
			saved_coordinator();
		},
		saved_coordinator,
		saved_status: (id: string, name: string) =>
			entries.get(name)?.id === id ? find(name)?.status : undefined,
		session_of: (name: string) => entry(name).id,
	};
}
