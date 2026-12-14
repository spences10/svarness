// /reload builds the app again in the terminal it is in: the renderer stays,
// and everything svarness opened at startup is opened again. So, waiting on
// the app ends when the reader closes it or when /reload asks for a new one.

import { transcript_text, type Conversation } from '@svarness/core';
import type { ChatMessage } from '@svarness/domain';
import type { open_history } from '@svarness/history';
import type { ExtensionResult } from './extensions/types.ts';
import type { AppServices } from './services.ts';

// What waiting on the app needs of the renderer, which opentui's has: it says
// when it is destroyed and when it has closed.
type StoppableRenderer = {
	readonly isDestroyed: boolean;
	once(event: 'destroy', listener: () => void): void;
	off(event: 'destroy', listener: () => void): void;
	closed: Promise<unknown>;
};

// Why the app stopped: the reader closed it, or /reload asked for the app to
// be built again.
export type Stop = 'closed' | 'reload';

// The session /reload was in, and how to wake the wait below.
let asked: { session: string } | undefined;
let wake: (() => void) | undefined;

// /reload asked for the app to be built again, in `session`.
export function request_reload(session: string) {
	asked = { session };
	wake?.();
}

// What /reload asked for, once: undefined when nothing asked for a reload.
export function take_reload() {
	const reload = asked;

	asked = undefined;

	return reload;
}

// Resolves when the app has closed, or when /reload asks for a new one.
export async function until_stopped(
	renderer: StoppableRenderer,
): Promise<Stop> {
	if (!renderer.isDestroyed && !asked)
		await new Promise<void>((end) => {
			const stop = () => {
				renderer.off('destroy', stop);
				end();
			};

			renderer.once('destroy', stop);
			wake = stop;
		});

	wake = undefined;

	if (take_reload()) return 'reload';

	await renderer.closed;

	return 'closed';
}

// /reload, as a command result: once the app has cleared the command line it
// stops waiting, and main() builds the app again in the same terminal.
export function reload_command(
	services:
		| Pick<AppServices, 'current_session' | 'flush_session'>
		| undefined,
): Extract<ExtensionResult, { kind: 'done' }> {
	if (!services) throw new Error('/reload is unavailable.');
	// A failed save must not tear down the only copy of the conversation.
	services.flush_session?.();

	return {
		kind: 'done',
		after: () => request_reload(services.current_session()),
	};
}

type ReloadApp = {
	database: string;
	conversation: Pick<Conversation, 'messages'>;
	services: Pick<
		AppServices,
		'workspace' | 'current_session' | 'resume_session'
	>;
};

// A one-hop handoff between two apps in this process, never a history row.
export function capture_reload({
	database,
	conversation,
	services,
}: ReloadApp) {
	return {
		id: services.current_session(),
		workspace: services.workspace,
		database,
		messages: conversation.messages,
	};
}

export type ReloadSession = ReturnType<typeof capture_reload>;

function same_message(before: ChatMessage, after: ChatMessage) {
	return (
		before.role === after.role &&
		before.compaction?.created_at === after.compaction?.created_at &&
		transcript_text(before) === transcript_text(after)
	);
}

// Reopen saved state (including pins and the model choice) as usual. Only
// reattach live data if the same transcript came back from the same store.
export function reopen_session(
	resume: ReloadSession | undefined,
	history: Pick<ReturnType<typeof open_history>, 'title'>,
	app: ReloadApp,
): boolean | undefined {
	if (!resume) return undefined;
	const { services, conversation, database } = app;
	const { workspace } = services;

	if (
		workspace !== resume.workspace ||
		!history.title(workspace, resume.id)
	)
		return false;
	services.resume_session(resume.id);
	const { messages } = conversation;

	if (
		database !== resume.database ||
		messages.length !== resume.messages.length ||
		!messages.every((m, i) => same_message(resume.messages[i], m))
	)
		return true;

	// Resume already restored model context. Keep the full live timing and
	// usage records for individual replies across an in-place reload.
	messages.forEach((message, i) => {
		const { telemetry } = resume.messages[i];

		if (telemetry) message.telemetry = telemetry;
	});

	return true;
}
