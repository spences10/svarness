import type { ExtensionContext } from '@svarness/domain/extension-api';
import { destination, is_local } from './provider.ts';
import type { Talk } from './talk.ts';

type Provider = ReturnType<Talk['providers']>[number];

const cancelled = 'Talk setup cancelled.';

function key_note(p: Provider) {
	if (p.key_source) return `key: ${p.key_source}`;

	return p.key === 'optional' ? 'key optional' : 'needs a key';
}

function keep_note(p: Provider) {
	if (p.key_source)
		return `Enter with nothing uses the ${p.key_source} key.`;

	return p.key === 'optional'
		? 'Leave it empty if the server needs no key.'
		: 'This provider needs a key.';
}

export async function talk_setup(talk: Talk, ctx: ExtensionContext) {
	const providers = talk.providers();

	const id = await ctx.ui.panel({
		kind: 'pick',
		title: 'Talk · choose a speech provider',
		options: providers.map((p) => ({
			id: p.id,
			label: p.name,
			description: [
				p.streams
					? 'words appear as you speak'
					: 'text after you stop',
				key_note(p),
			].join(' · '),
		})),
	});

	const provider = providers.find((p) => p.id === id);

	if (!provider) return cancelled;

	const frame = {
		title: `Talk · ${provider.name}`,
		footer: 'Enter next · Esc cancel',
		allow_empty: true,
	};

	const fields = { endpoint: '', model: '' };

	for (const field of ['endpoint', 'model'] as const) {
		const value = await ctx.ui.panel({
			...frame,
			kind: 'input',
			text:
				field === 'endpoint'
					? 'Endpoint · any server that speaks this protocol'
					: 'Model',
			value: provider.chosen[field] ?? provider.defaults[field],
		});

		if (value === undefined) return cancelled;
		fields[field] = value.trim() || provider.defaults[field];
	}

	const where =
		destination(fields.endpoint) +
		(is_local(fields.endpoint) ? ', on this machine' : '');

	let error: string | undefined;
	let key: string | undefined;

	do {
		key = await ctx.ui.panel({
			...frame,
			kind: 'secret',
			text: `Audio goes to ${where}.`,
			detail: `The key is stored in ${talk.path} (0600), never in the conversation. ${keep_note(provider)}`,
			placeholder: 'paste or type',
			error,
		});

		if (key === undefined || ctx.signal.aborted) return cancelled;
		error = `${provider.name} needs a key.`;
	} while (
		!key &&
		!provider.key_source &&
		provider.key === 'required'
	);

	const status = talk.setup({
		provider: provider.id,
		...fields,
		key: key || undefined,
	});

	return `Talk is on · ${status.provider.name} (${status.model}) · audio goes to ${where}. Hold Space to dictate.`;
}
