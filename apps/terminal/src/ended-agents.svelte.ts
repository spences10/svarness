import { Conversation } from '@svarness/core';
import type { open_history } from '@svarness/history';
import type { AppServices } from './services';
import { ended_agent, type EndedAgent } from '@svarness/view';

// A conversation that only shows a saved transcript: it has no model to ask.
const read_only_model = {
	reply: () =>
		Promise.reject(new Error('An ended agent is read-only.')),
};

// The agents a coordinator session saved, as ended agents: each one's
// transcript in a conversation of its own, oldest first.
export function load_ended_agents(
	history: ReturnType<typeof open_history>,
	workspace: string,
	coordinator: string,
): EndedAgent[] {
	return history.agents(workspace, coordinator).flatMap((saved) => {
		const messages = history.load(workspace, saved.id);

		if (!messages) return [];
		const chat = new Conversation({ model: read_only_model });

		chat.restore(messages);

		return [ended_agent(saved.name, chat)];
	});
}

// Gives a session's services the agents of the session it resumes, as
// ended agents; a new session or a branch has none.
export function track_ended_agents(
	services: Pick<
		AppServices,
		| 'resume_session'
		| 'new_session'
		| 'branch_session'
		| 'ended_agents'
	>,
	history: ReturnType<typeof open_history>,
	workspace: string,
) {
	let ended = $state.raw<EndedAgent[]>([]);
	const resume = services.resume_session.bind(services);
	const start = services.new_session.bind(services);
	const branch = services.branch_session.bind(services);

	services.resume_session = (id) => {
		resume(id);
		ended = load_ended_agents(history, workspace, id);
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
