import type { AgentArchive } from '@svarness/view';
import type { HistoryGroup } from '../wire/index.ts';
import { route_json, type Routed } from './response.ts';

export type ArchiveServices = {
	agent_archive?: AgentArchive;
	list_sessions?(
		query?: string,
	): readonly { id: string; title: string }[];
};

// GET /api/history: the coordinator sessions and their saved agents.
export function archive_route(
	services: ArchiveServices,
	url: URL,
): Routed {
	const groups: HistoryGroup[] =
		services
			.list_sessions?.(url.searchParams.get('q') ?? undefined)
			.map(({ id, title }) => ({
				id,
				title,
				agents: services.agent_archive?.list(id) ?? [],
			})) ?? [];

	return route_json(groups);
}
