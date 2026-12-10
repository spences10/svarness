// /reload builds the app again in the terminal it is in: the renderer stays,
// and everything svarness opened at startup is opened again. So, waiting on
// the app ends when the reader closes it or when /reload asks for a new one.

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
	services: Pick<AppServices, 'current_session'> | undefined,
): Extract<ExtensionResult, { kind: 'done' }> {
	if (!services) throw new Error('/reload is unavailable.');

	return {
		kind: 'done',
		after: () => request_reload(services.current_session()),
	};
}

// The session /reload was in, opened again in the new app; one that was never
// saved has nothing to reopen, so the new app starts a fresh session. True
// when the session came back; undefined on an ordinary launch.
export function reopen_session(
	resume: string | undefined,
	history: Pick<ReturnType<typeof open_history>, 'load'>,
	services: Pick<AppServices, 'resume_session'>,
	workspace: string,
): boolean | undefined {
	if (resume === undefined) return undefined;

	if (!history.load(workspace, resume)) return false;

	services.resume_session(resume);

	return true;
}
