import { Conversation } from '@svarness/core';
import type {
	ChatModel,
	CommandRunner,
	WidgetSource,
} from '@svarness/domain';
import { open_database } from '@svarness/sqlite';
import { open_session_stores } from '../open-stores.ts';
import { bind_session_services } from '../session/services.svelte.ts';

async function unexpected_tool(): Promise<never> {
	throw new Error('Unexpected workspace tool call');
}

export function open_test_session(
	model: ChatModel = { async reply() {} },
	auto_name = () => true,
	shell?: CommandRunner,
	database = ':memory:',
	workspace = '/project',
) {
	const db = open_database(database);
	const stores = open_session_stores(db, auto_name, (text) => text);
	const { observability } = stores;

	if (!observability)
		throw new Error('Expected an observability log');

	const sources: WidgetSource[] = [];
	const chat = new Conversation({ model, sources, shell });

	const session = bind_session_services(chat, stores, workspace, {
		list_files: unexpected_tool,
		read: unexpected_tool,
		read_text: unexpected_tool,
		read_image: unexpected_tool,
		codemode: unexpected_tool,
	});

	return {
		db,
		stores: { ...stores, observability },
		chat,
		sources,
		session,
		close: () => {
			session.dispose();
			chat.dispose();
			db.close();
		},
	};
}
