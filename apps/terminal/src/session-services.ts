import type { ChatMessage, Conversation } from '@sth/core';
import type { create_workspace_tools } from '@sth/local';
import type { open_store } from '@sth/storage';
import { randomUUID } from 'node:crypto';
import type { AppServices } from './services';

// Only completed conversation turns go to disk. Hydration is deliberately not
// a turn: it cannot re-run a tool, restore an approval, or start a new record.
export function bind_session_services(
	chat: Conversation,
	store: ReturnType<typeof open_store>,
	workspace: string,
	tools: Pick<
		Awaited<ReturnType<typeof create_workspace_tools>>,
		'list_files' | 'codemode'
	>,
) {
	const controller = new AbortController();
	let id: string = randomUUID();
	let saved = chat.getState().messages;
	let completed = saved;
	let switching = false;
	const flush = () => {
		if (completed !== saved && completed.length) {
			store.save(workspace, id, completed);
			saved = completed;
		}
	};
	const off = chat.subscribe((state) => {
		if (switching || state.phase !== 'idle') return;
		completed = state.messages;
		// Do not throw into model streaming/approval callbacks. If storage is
		// temporarily busy, retry on the next completed turn, switch or exit.
		try {
			flush();
		} catch {
			/* surfaced if the explicit flush also fails */
		}
	});
	function switch_to(next: string, messages: readonly ChatMessage[]) {
		if (chat.getState().phase !== 'idle')
			throw new Error(
				'Finish the current turn before changing sessions.',
			);
		flush();
		switching = true;
		try {
			chat.restore(messages);
			id = next;
			saved = completed = chat.getState().messages;
		} finally {
			switching = false;
		}
	}
	const services: AppServices = {
		initialTheme: store.getTheme() ?? 'Midnight',
		chooseTheme: (name) => store.setTheme(name),
		listSessions(query) {
			flush();
			return store.list(workspace, query);
		},
		resumeSession(selected) {
			flush();
			const messages = store.load(workspace, selected);
			if (!messages)
				throw new Error(
					'Session no longer available for this workspace.',
				);
			switch_to(selected, messages);
		},
		newSession() {
			switch_to(randomUUID(), []);
		},
		listFiles: (directory) =>
			tools.list_files(directory, controller.signal),
		runCode: (code) => tools.codemode(code, controller.signal),
	};
	return {
		services,
		dispose() {
			off();
			controller.abort();
			flush();
		},
	};
}
