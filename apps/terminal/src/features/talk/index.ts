import { Talk } from '@svarness/talk';
import { feature_panel, type Feature } from '../feature';
import { talk_command } from './commands';
import { Dictation } from './dictation.svelte';
import TalkPanel from './panel.svelte';

// Voice input: /talk, hold Space to dictate, and the setup panel.
export const talk: Feature<Talk> = {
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
					? feature_panel(TalkPanel, { talk })
					: undefined,
			key: (key) => dictation.key(key),
			title: () => dictation.title,
			dispose: () => dictation.cancel(),
		};
	},
};
