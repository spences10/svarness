import { untitled_session_text } from '@svarness/presentation';
import type { Choice } from './commands/commands.ts';
import type { AppServices } from './services.ts';

// Group forks and earlier-turn branches under their parent when listed.
export function history_options(
	services?: AppServices,
	query?: string,
): Choice[] {
	const sessions = services?.list_sessions(query) ?? [];
	const current = services?.current_session();
	const ids = new Set(sessions.map((s) => s.id));

	const children = Map.groupBy(
		sessions.filter((s) => s.parent_id && ids.has(s.parent_id)),
		(s) => s.parent_id,
	);

	function origin(parent: string | null, turn: number | null) {
		if (!parent) return '';

		return turn === null ? ' (fork)' : ` (from turn ${turn + 1})`;
	}

	const option = (
		{
			id,
			title,
			updated,
			parent_id,
			parent_turn,
		}: (typeof sessions)[number],
		nested: boolean,
	): Choice => ({
		id,
		label:
			(nested ? '↳ ' : '') +
			(title || untitled_session_text) +
			origin(parent_id, parent_turn),
		description:
			new Date(updated).toLocaleString() +
			(id === current ? ' · current' : ''),
	});

	const out: Choice[] = [];

	const add = (
		session: (typeof sessions)[number],
		nested: boolean,
	) => {
		out.push(option(session, nested));

		for (const agent of services?.agent_archive?.list(session.id) ??
			[]) {
			out.push({
				id: agent.id,
				label: `${nested ? '    ' : '  '}↳ Agent ${agent.name}`,
				description:
					`${agent.status}` +
					(agent.id === current ? ' · current' : ''),
			});
		}

		for (const child of children.get(session.id) ?? [])
			add(child, true);
	};

	for (const session of sessions)
		if (!(session.parent_id && ids.has(session.parent_id)))
			add(session, false);

	return out;
}
