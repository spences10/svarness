import type { Conversation } from '@svarness/core';
import { ticker } from '@svarness/ui';
import { tab_state, tab_title } from '@svarness/view';
import { getRenderer } from 'opentui-svelte';
import type { MountedExtensions } from './extensions/index.ts';
import type { AppServices } from './services.ts';
import type { Settings } from './settings.svelte.ts';

type Chat = Pick<
	Conversation,
	'phase' | 'pending' | 'pending_command' | 'round_limit'
>;

// Working, waiting for the user, or idle, as the tab title shows it.
// `busy` is something the app itself runs, e.g. a slash command.
export function app_tab_state(
	chat: Chat,
	extensions: Pick<MountedExtensions, 'waiting'>,
	busy: string,
) {
	return tab_state(
		chat.phase !== 'idle' || !!busy,
		!!(chat.pending ?? chat.pending_command) ||
			!!chat.round_limit ||
			extensions.waiting,
	);
}

// What the title reads from the app, read again on every change.
type App = {
	chat: Chat;
	settings: Pick<
		Settings,
		'tab_title' | 'title_spinner' | 'spinner_speed' | 'project'
	>;
	services?: Pick<AppServices, 'session_name'>;
	mounted: Pick<MountedExtensions, 'waiting'>;
	busy: string;
};

// Keeps the terminal tab's title on the session (docs/settings.md, Tab
// title). Call while the app component starts.
export function sync_tab_title(app: () => App) {
	const renderer = getRenderer();

	// OpenTUI refuses control writes outside a live session: test
	// renderers, and the moment the app quits.
	const set = (title: string) => {
		try {
			renderer.setTerminalTitle(title);
		} catch {
			// No session to write to.
		}
	};

	const tick = $derived(ticker(Number(app().settings.spinner_speed)));
	const on = $derived(app().settings.tab_title === 'on');

	// The terminal is outside Svelte, so these are effects. Turning the
	// setting off, or quitting, clears the title for the shell to set again.
	$effect(() => {
		if (on) return () => set('');
	});

	$effect(() => {
		if (!on) return;
		const { chat, settings, services, mounted, busy } = app();
		const state = app_tab_state(chat, mounted, busy);

		set(
			tab_title({
				state,
				// Read only while working, so the interval stops when idle.
				tick: state === 'working' ? tick() : 0,
				spinner: settings.title_spinner,
				name: services?.session_name?.() ?? '',
				project: settings.project,
			}),
		);
	});
}
