import type { AppServices } from '@svarness/app/services';
import type { Settings } from '@svarness/app/settings/settings.svelte';
import type { Conversation } from '@svarness/core';
import { get_primitives, ticker } from '@svarness/ui';
import { tab_state, tab_title } from '@svarness/presentation';
import { getRenderer } from 'opentui-svelte';
import type { MountedExtensions } from './extensions/index.ts';

type Chat = Pick<Conversation, 'phase'>;

// Working, waiting for the user, or idle, as the tab title shows it.
// `busy` is something the app itself runs, e.g. a slash command.
export function app_tab_state(
	chat: Chat,
	extensions: Pick<MountedExtensions, 'waiting'>,
	busy: string,
) {
	return tab_state(
		chat.phase !== 'idle' || !!busy,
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
	const primitives = get_primitives();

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
				tick,
				reduced_motion: primitives.reduced_motion(),
				spinner: settings.title_spinner,
				name: services?.session_name?.() ?? '',
				project: settings.project,
			}),
		);
	});
}
