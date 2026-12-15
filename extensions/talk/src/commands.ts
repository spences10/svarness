import type {
	ExtensionApi,
	ExtensionContext,
} from '@svarness/domain/extension-api';
import { TalkInput } from './dictation.ts';
import { talk_setup } from './setup.ts';
import { Talk, type TalkStatus } from './talk.ts';

export const talk_command_info = {
	name: 'talk',
	description:
		'Dictate (hold Space) · setup, on, off, forget, status',
} as const;

const talk_usage =
	'/talk starts dictation · /talk setup · /talk on · /talk off · /talk forget · /talk status';

const hold_hint = 'Hold Space to dictate; release to stop.';

// What /talk status says: state, provider, where audio goes and where the
// key comes from. Never the key.
function talk_status_text(s: TalkStatus, error?: string) {
	const keyed = s.key_source ? `key: ${s.key_source}` : 'no key';

	let state: string;
	let next: string;

	if (!s.key_source && s.provider.key === 'required') {
		state = 'not set up';
		next = 'Run /talk setup.';
	} else if (!s.enabled) {
		state = 'off';
		next = 'Run /talk on.';
	} else {
		state = 'ready';
		next = hold_hint;
	}

	return [
		`Talk · ${state} · ${s.provider.name} (${s.model}) · ${keyed}`,
		`Audio goes to ${s.destination}${s.local ? ', on this machine' : ''}.`,
		error,
		next,
	]
		.filter(Boolean)
		.join('\n');
}

function talk_command(
	args: string,
	ctx: ExtensionContext,
	talk: Talk,
	input: TalkInput,
) {
	switch (args.trim().toLowerCase()) {
		case '': {
			const status = talk.status();

			if (!status.ready) return talk_status_text(status, talk.error);

			// Wait for /talk to leave the draft before dictating into it.
			return ctx.after_command(() => input.toggle(ctx));
		}

		case 'setup':
			if (talk.error) throw new Error(talk.error);

			return talk_setup(talk, ctx);
		case 'on': {
			const status = talk.enable(true);

			return status.ready
				? `Talk is on · audio goes to ${status.destination}. ${hold_hint}`
				: talk_status_text(status);
		}

		case 'off':
			talk.enable(false);

			return 'Talk is off. Stored keys were kept.';
		case 'forget':
			return talk.forget()
				? `Talk is off and its stored keys were removed from ${talk.path}.`
				: 'Talk is off. No keys were stored.';
		case 'status':
			return talk_status_text(talk.status(), talk.error);
		default:
			throw new Error(`Usage: ${talk_usage}`);
	}
}

export function talk_registration(talk: Talk | undefined) {
	return (api: ExtensionApi) => {
		const input = talk && new TalkInput(talk);

		api.register_command({
			...talk_command_info,
			run(args, ctx) {
				if (!talk || !input)
					throw new Error('Talk is unavailable in the offline demo.');

				return talk_command(args, ctx, talk, input);
			},
		});

		if (!input) return;
		api.on('key', (event, ctx) => input.key(event, ctx));
		api.on('blur', () => input.cancel());
		api.on_dispose(() => input.cancel());
	};
}

export function register_talk(api: ExtensionApi) {
	talk_registration(new Talk({ config_dir: api.config_dir }))(api);
}
