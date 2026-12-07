import type { Talk, TalkStatus } from '@svarness/talk';

export const talk_usage =
	'/talk starts dictation · /talk setup · /talk on · /talk off · /talk forget · /talk status';

const hold_hint =
	'Hold Space on an empty composer to dictate; release to stop. Where the terminal does not report releases, the next Space stops.';

// What /talk status says: state, provider, where audio goes and where the
// key comes from. Never the key.
export function talk_status_text(s: TalkStatus, error?: string) {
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

export type TalkResult =
	| { kind: 'talk_setup' }
	| { kind: 'dictate' }
	| { kind: 'message'; text: string };

export function talk_command(args: string, talk?: Talk): TalkResult {
	if (!talk)
		throw new Error('Talk is unavailable in the offline demo.');

	const message = (text: string) => ({
		kind: 'message' as const,
		text,
	});

	switch (args.trim().toLowerCase()) {
		case '': {
			const status = talk.status();

			return status.ready
				? { kind: 'dictate' }
				: message(talk_status_text(status, talk.error));
		}

		case 'setup':
			if (talk.error) throw new Error(talk.error);

			return { kind: 'talk_setup' };
		case 'on': {
			const status = talk.enable(true);

			return message(
				status.ready
					? `Talk is on · audio goes to ${status.destination}. ${hold_hint}`
					: talk_status_text(status),
			);
		}

		case 'off':
			talk.enable(false);

			return message('Talk is off. Stored keys were kept.');
		case 'forget':
			return message(
				talk.forget()
					? `Talk is off and its stored keys were removed from ${talk.path}.`
					: 'Talk is off. No keys were stored.',
			);
		case 'status':
			return message(talk_status_text(talk.status(), talk.error));
		default:
			throw new Error(`Usage: ${talk_usage}`);
	}
}
