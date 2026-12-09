import { Conversation, type ChatMessage } from '@svarness/core';
import type { AgentSummary, History } from '@svarness/history';
import {
	agent_ended_status_text,
	ended_agent,
	type EndedAgent,
} from '@svarness/view';
import type { AppServices } from './services';

type LiveStatus = (id: string, name: string) => string | undefined;

function saved_conversation(messages: readonly ChatMessage[]) {
	const chat = new Conversation({
		model: {
			reply: () =>
				Promise.reject(new Error('A saved transcript is read-only.')),
		},
	});

	chat.restore(messages);

	return chat;
}

export function load_ended_agents(
	history: History,
	workspace: string,
	coordinator: string,
	live?: LiveStatus,
	hidden?: (agent: EndedAgent) => void,
): EndedAgent[] {
	return history.agents(workspace, coordinator).flatMap((saved) => {
		if (saved.panel_hidden || live?.(saved.id, saved.name)) return [];
		const messages = history.load(workspace, saved.id);

		if (!messages) return [];

		const agent: EndedAgent = {
			...ended_agent(saved.name, saved_conversation(messages)),
			saved_id: saved.id,
		};

		agent.hide = () => {
			if (
				live?.(saved.id, saved.name) ||
				!history.hide_agent(workspace, coordinator, saved.id)
			)
				return false;
			hidden?.(agent);

			return true;
		};

		return [agent];
	});
}

export function track_ended_agents(
	services: Pick<
		AppServices,
		| 'resume_session'
		| 'new_session'
		| 'branch_session'
		| 'ended_agents'
		| 'agent_archive'
	>,
	history: History,
	workspace: string,
	live?: LiveStatus,
) {
	let ended = $state.raw<EndedAgent[]>([]);
	const resume = services.resume_session.bind(services);
	const start = services.new_session.bind(services);
	const branch = services.branch_session.bind(services);

	const status = (a: AgentSummary) =>
		live?.(a.id, a.name) ?? agent_ended_status_text;

	services.agent_archive = {
		list: (parent) =>
			history
				.agents(workspace, parent)
				.map((a) => ({ id: a.id, name: a.name, status: status(a) })),
	};
	services.resume_session = (id) => {
		const agent = history
			.list(workspace)
			.flatMap((s) => history.agents(workspace, s.id))
			.find((a) => a.id === id);

		// A running agent keeps saving its own transcript, so leaving the
		// session it works for would let two writers share one session.
		if (agent && live?.(agent.id, agent.name))
			throw new Error(`Agent ${agent.name} is still running.`);
		resume(id);
		ended = load_ended_agents(
			history,
			workspace,
			id,
			live,
			(hidden) => {
				ended = ended.filter((a) => a !== hidden);
			},
		);
	};

	services.new_session = () => {
		start();
		ended = [];
	};

	services.branch_session = (turn) => {
		const draft = branch(turn);
		ended = [];

		return draft;
	};

	services.ended_agents = () => ended;
}
