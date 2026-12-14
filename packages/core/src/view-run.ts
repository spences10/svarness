import {
	max_view_data_bytes,
	type ChatMessage,
	type ViewPort,
	type ViewRunner,
} from '@svarness/domain';
import {
	max_items,
	max_render_items,
	type ViewData,
	validate_template,
	view_is_cut,
} from '@svarness/views';
import { view_marker } from './markers.ts';

// Views one reply may hold.
export const max_views = 8;
const view_name = /^[\p{L}\p{N} ._-]{1,64}$/u;

// Validates first, so a rejected template runs nothing and stores nothing.
// `current` is false once the reply has ended. Resolves to the result text
// for the model.
export async function create_view(
	runner: ViewRunner,
	reply: ChatMessage,
	current: () => boolean,
	signal: AbortSignal,
	view: { name: string; template: string; script: string },
): Promise<string> {
	const { name, template, script } = view;
	const label = name.trim();

	if (!view_name.test(label))
		return 'Invalid view name: use 1 to 64 letters, digits, spaces, dots, dashes or underscores. Nothing was shown.';

	if ((reply.views?.length ?? 0) >= max_views)
		return `A reply holds at most ${max_views} views. Nothing was shown.`;
	const checked = validate_template(template);

	if (!checked.ok)
		return `Template rejected; nothing was shown. Fix these and call create_view again:\n${checked.errors.map((e) => `- ${e}`).join('\n')}`;
	let data: unknown;

	try {
		data = await runner.run(script, signal);
	} catch (error) {
		signal.throwIfAborted();

		const text =
			error instanceof Error ? error.message : String(error);

		return `View script failed; nothing was shown: ${text.slice(0, 500)}`;
	}

	signal.throwIfAborted();
	let json: string | undefined;

	try {
		json = JSON.stringify(data);
	} catch {
		json = undefined;
	}

	if (json === undefined)
		return 'The view script must return a JSON value. Nothing was shown.';
	const bytes = new TextEncoder().encode(json).length;

	if (bytes > max_view_data_bytes)
		return `View data is ${bytes} bytes; the limit is ${max_view_data_bytes}. Return less. Nothing was shown.`;

	if (!current()) throw new Error('This reply has ended.');
	// Assign then read back: `??=` would return the raw array, not the proxy.
	reply.views ??= [];
	const kept: ViewData = JSON.parse(json);
	reply.views.push({ name: label, template, data: kept });
	reply.text += view_marker(reply.views.length - 1);

	const preview = json.length > 300 ? json.slice(0, 300) + '…' : json;

	const shown = `Showing view "${label}" in your reply (${bytes} bytes of data): ${preview}`;

	return view_is_cut(template, kept)
		? `${shown}\nThe view was cut: a view draws at most ${max_items} items in one list and ${max_render_items} in all, and this one held more, so the user sees only the first ones and a note saying so. Call create_view again with a smaller view.`
		: shown;
}

// The model's way to build views in a reply. A view is taken while `live`
// is true and `running` is still that reply.
export function view_port(
	runner: ViewRunner,
	at: () => ChatMessage,
	[live, running]: readonly [
		() => boolean,
		() => ChatMessage | undefined,
	],
	signal: AbortSignal,
): ViewPort {
	const current = (reply: ChatMessage) =>
		live() && reply === running();

	return {
		create: (name, template, script) => {
			const reply = at();

			return create_view(
				runner,
				reply,
				() => current(reply),
				signal,
				{ name, template, script },
			);
		},
	};
}
