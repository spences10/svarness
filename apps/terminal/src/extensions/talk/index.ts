import { talk_commands } from '@svarness/app/extensions/commands';
import { talk_command } from '@svarness/app/extensions/talk/commands';
import { Talk } from '@svarness/talk';
import { extension_panel, type Extension } from '../extension.ts';
import { TerminalDictation } from './dictation.svelte.ts';
import TalkPanel from './panel.svelte';
import { talk_web } from './web.ts';

// Voice input: /talk, hold Space to dictate, and the setup panel in the
// terminal; hold Space in the browser twin too.
export const talk: Extension<Talk> = {
	id: 'talk',
	commands: talk_commands,
	// Its keys sit beside the model credentials.
	start: (live) => new Talk({ auth_path: live.auth_path }),
	mount(host, talk) {
		const dictation = new TerminalDictation(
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
