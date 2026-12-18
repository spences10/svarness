import type { ExtensionApi, ExtensionContext } from 'svarness';
import { TalkInput } from './dictation.ts';
import { talk_settings, talk_status_text } from './settings.ts';
import { talk_setup } from './setup.ts';
import { talk_path } from './store.ts';
import { Talk } from './talk.ts';

const talk_command_info = {
	name: 'talk',
	description:
		'Voice input (hold Space) · setup, on, off, forget, status',
} as const;

const talk_usage =
	'/talk starts recording · /talk setup · /talk on · /talk off · /talk forget · /talk status';

function talk_command(
	args: string,
	ctx: ExtensionContext,
	talk: Talk,
	input: TalkInput,
) {
	switch (args.trim().toLowerCase()) {
		case '': {
			const status = talk.status();

			if (!status.ready || (status.mode === 'native' && !ctx.audio))
				return talk_status_text(status, ctx, talk.error);

			return ctx.after_command(() => input.toggle(ctx));
		}

		case 'setup':
			if (talk.error) throw new Error(talk.error);

			return talk_setup(talk, ctx);
		case 'on':
			return talk_status_text(talk.enable(true), ctx);

		case 'off':
			talk.enable(false);

			return 'Talk is off. Stored keys were kept.';
		case 'forget':
			return talk.forget()
				? `Talk is off and its stored keys were removed from ${talk.path}.`
				: 'Talk is off. No keys were stored.';
		case 'status':
			return talk_status_text(talk.status(), ctx, talk.error);
		default:
			throw new Error(`Usage: ${talk_usage}`);
	}
}

export default function register_talk(api: ExtensionApi) {
	const talk = new Talk({
		file: api.helpers.private_file(talk_path(api.config_dir)),
	});

	const input = new TalkInput(talk);

	api.register_settings_group(talk_settings(talk));
	api.register_command({
		...talk_command_info,
		run: (args, ctx) => talk_command(args, ctx, talk, input),
	});
	api.on('key', (event, ctx) => input.key(event, ctx));
	api.on('blur', () => input.cancel());
	api.on_dispose(() => input.cancel());
}
