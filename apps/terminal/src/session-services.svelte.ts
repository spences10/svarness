import {
	transcript_text,
	type ChatMessage,
	type Conversation,
} from '@sth/core';
import type { create_workspace_tools } from '@sth/local';
import type { open_store } from '@sth/storage';
import { randomUUID } from 'node:crypto';
import type { AppServices } from './services';

// Only completed conversation turns go to disk. Hydration is deliberately not
// a turn: it cannot re-run a tool or restore a pending approval.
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
	let saved = '';
	const transcript = (): ChatMessage[] =>
		chat.messages.map((message) => ({
			role: message.role,
			text: transcript_text(message),
			telemetry: $state.snapshot(message.telemetry),
		}));
	const flush = () => {
		if (chat.phase !== 'idle') return;
		const messages = transcript();
		const key = JSON.stringify(messages);
		if (key === saved || !messages.length) return;
		store.save(workspace, id, messages);
		saved = key;
	};
	// Save each completed turn. Reading phase first means streaming deltas
	// don't re-run this until the turn settles.
	const stop_saving = $effect.root(() => {
		$effect(() => {
			if (chat.phase !== 'idle') return;
			transcript();
			// Do not throw into the reactive graph. If storage is busy, retry
			// on the next completed turn, switch or exit.
			try {
				flush();
			} catch {
				/* surfaced if the explicit flush also fails */
			}
		});
	});
	function switch_to(next: string, messages: readonly ChatMessage[]) {
		if (chat.phase !== 'idle')
			throw new Error(
				'Finish the current turn before changing sessions.',
			);
		flush();
		chat.restore(messages);
		id = next;
		saved = JSON.stringify(transcript());
	}
	const services: AppServices = {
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
		usage(scope) {
			flush();
			return store.usage(
				workspace,
				scope === 'session' ? id : undefined,
			);
		},
	};
	return {
		services,
		// The sidecar for the current session; it changes on /new and resume.
		context: () => store.context(workspace, id),
		dispose() {
			stop_saving();
			controller.abort();
			flush();
		},
	};
}
