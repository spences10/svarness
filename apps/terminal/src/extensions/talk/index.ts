import { talk_commands } from '@svarness/app/extensions/commands';
import { Talk, talk_command } from '@svarness/talk';
import { extension_panel, type Extension } from '../extension.ts';
import { Dictation } from './dictation.svelte.ts';
import TalkPanel from './panel.svelte';

// Voice input: /talk, hold Space to dictate, and the setup panel.
export const talk: Extension<Talk> = {
	id: 'talk',
	switch: {
		label: 'Talk',
		hint: 'Voice input and the hold-Space shortcut. Configure dictation with /talk setup.',
	},
	commands: talk_commands,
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
};
