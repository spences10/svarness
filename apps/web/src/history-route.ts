import {
	transcript_missing_text,
	type AgentArchive,
} from '@svarness/view';
import type { Conversation } from '@svarness/core';
import type { HistoryResponse } from './wire';
import type { Routed } from './routes';
import { wire_messages } from './wire-messages';

export type ArchiveServices = {
	agent_archive?: AgentArchive;
	list_sessions?(
		query?: string,
	): readonly { id: string; title: string }[];
};

function archive_selection(
	services: ArchiveServices,
	query: URLSearchParams,
) {
	const parent = query.get('parent');
	const id = query.get('agent');

	return parent && id
		? services.agent_archive?.open(parent, id)
		: undefined;
}

export function messages_for_asset(
	services: ArchiveServices,
	url: URL,
	chat: Conversation,
) {
	if (
		!url.searchParams.has('parent') &&
		!url.searchParams.has('agent')
	)
		return chat.messages;

	return (
		archive_selection(services, url.searchParams)?.messages ?? []
	);
}

export function archive_route(
	services: ArchiveServices,
	url: URL,
): Routed {
	const json = (value: HistoryResponse) => ({
		status: 200,
		type: 'application/json',
		body: JSON.stringify(value),
	});

	if (
		url.searchParams.has('parent') ||
		url.searchParams.has('agent')
	) {
		const saved = archive_selection(services, url.searchParams);

		if (!saved)
			return {
				status: 404,
				type: 'text/plain',
				body: transcript_missing_text,
			};

		return json({
			name: saved.name,
			status: saved.status,
			messages: wire_messages(saved.messages),
		});
	}

	return json(
		services
			.list_sessions?.(url.searchParams.get('q') ?? undefined)
			.map(({ id, title }) => ({
				id,
				title,
				agents: services.agent_archive?.list(id) ?? [],
			})) ?? [],
	);
}
