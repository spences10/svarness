import { Talk } from '@svarness/talk';
import { extension_panel, type Extension } from '../extension.ts';
import { talk_command } from './commands.ts';
import { Dictation } from './dictation.svelte.ts';
import TalkPanel from './panel.svelte';
import { talk_web } from './web.ts';

// Voice input: /talk, hold Space to dictate, and the setup panel in the
// terminal; hold Space in the browser twin too.
export const talk: Extension<Talk> = {
	id: 'talk',
	commands: [
		{
			id: 'talk',
			label: '/talk',
			description:
				'Dictate (hold Space) · setup, on, off, forget, status',
		},
	],
	// Its keys sit beside the model credentials.
	start: (live) => new Talk({ auth_path: live.auth_path }),
	mount(host, talk) {
		const dictation = new Dictation(
			() => talk,
			host.composer,
			host.theme,
			host.report,
		);

		return {
			run: (_command, args) =>
				talk_command(args, talk, () => dictation.toggle()),
			panel: (id) =>
				id === 'setup' && talk
					? extension_panel(TalkPanel, { talk })
					: undefined,
			key: (key) => dictation.key(key),
			title: () => dictation.title,
			dispose: () => dictation.cancel(),
		};
	},
	web: { part: talk_web },
};
