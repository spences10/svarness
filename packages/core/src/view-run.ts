import {
	max_items,
	max_render_items,
	max_view_data_bytes,
	type ViewData,
	validate_template,
	view_is_cut,
} from '@svarness/views';
import type {
	ChatMessage,
	ViewPort,
	ViewRunner,
} from './contracts.ts';
import { view_marker } from './markers.ts';
import { failed_tool } from './tool-failure.ts';

// Views one reply may hold.
export const max_views = 8;
const view_name = /^[\p{L}\p{N} ._-]{1,64}$/u;

// Validates first, so a rejected template runs nothing and stores nothing.
export function view_port(
	runner: ViewRunner,
	at: () => ChatMessage,
	[live, running]: readonly [
		() => boolean,
		() => ChatMessage | undefined,
	],
	signal: AbortSignal,
): ViewPort {
	const create: ViewPort['create'] = async (
		name,
		template,
		script,
	) => {
		const reply = at();
		const label = name.trim();

		if (!view_name.test(label))
			return failed_tool(
				'Invalid view name: use 1 to 64 letters, digits, spaces, dots, dashes or underscores. Nothing was shown.',
			);

		if ((reply.views?.length ?? 0) >= max_views)
			return failed_tool(
				`A reply holds at most ${max_views} views. Nothing was shown.`,
			);
		const checked = validate_template(template);

		if (!checked.ok)
			return failed_tool(
				`Template rejected; nothing was shown. Fix these and call create_view again:\n${checked.errors.map((e) => `- ${e}`).join('\n')}`,
			);
		let data: unknown;

		try {
			data = await runner.run(script, signal);
		} catch (error) {
			signal.throwIfAborted();

			const text =
				error instanceof Error ? error.message : String(error);

			return failed_tool(
				`View script failed; nothing was shown: ${text.slice(0, 500)}`,
			);
		}

		signal.throwIfAborted();
		let json: string | undefined;

		try {
			json = JSON.stringify(data);
		} catch {
			json = undefined;
		}

		if (json === undefined)
			return failed_tool(
				'The view script must return a JSON value. Nothing was shown.',
			);
		const bytes = new TextEncoder().encode(json).length;

		if (bytes > max_view_data_bytes)
			return failed_tool(
				`View data is ${bytes} bytes; the limit is ${max_view_data_bytes}. Return less. Nothing was shown.`,
			);

		if (!live() || reply !== running())
			throw new Error('This reply has ended.');
		// Assign then read back: `??=` would return the raw array, not the proxy.
		reply.views ??= [];
		const kept: ViewData = JSON.parse(json);
		reply.views.push({ name: label, template, data: kept });
		reply.text += view_marker(reply.views.length - 1);

		const preview =
			json.length > 300 ? json.slice(0, 300) + '…' : json;

		const shown = `Showing view "${label}" in your reply (${bytes} bytes of data): ${preview}`;

		const text = view_is_cut(checked.root, kept)
			? `${shown}\nThe view was cut: a view draws at most ${max_items} items in one list and ${max_render_items} in all, and this one held more, so the user sees only the first ones and a note saying so. Call create_view again with a smaller view.`
			: shown;

		return { text, is_error: false };
	};

	return { create };
}
