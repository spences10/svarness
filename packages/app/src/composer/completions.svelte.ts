import { is_command_start, mention_at } from '@svarness/presentation';
import type { completion_at } from '../commands/completion.ts';

import type { AppServices } from '../services.ts';

function snippet_options(
	library: NonNullable<AppServices['library']>,
) {
	try {
		const entries = library.list('snippet');

		return {
			entries,
			options: entries.map(({ name, scope }) => ({
				id: name,
				label: ';' + name,
				description: scope ?? 'saved',
			})),
			empty: entries.length
				? 'No matches'
				: 'Esc, then Ctrl+G → Save as snippet',
		};
	} catch (error) {
		return { entries: [], options: [], empty: String(error) };
	}
}

export type CompletionSources = {
	library?: () => AppServices['library'];
	draft: () => string;
	caret: () => number;
	dismissed: () => string;
	blocked: () => boolean;
	complete_args: (draft: string) => ReturnType<typeof completion_at>;
	files: () => boolean;
	mention_command?: () => string | undefined;
};

export class Completions {
	commands: boolean;
	args: ReturnType<typeof completion_at>;
	mention: ReturnType<typeof mention_at>;
	snippet:
		| (ReturnType<typeof snippet_options> & { query: string })
		| undefined;

	get visible() {
		return (
			this.commands || !!this.args || !!this.mention || !!this.snippet
		);
	}

	constructor(from: CompletionSources) {
		const open = $derived(
			!from.blocked() && from.draft() !== from.dismissed(),
		);

		this.commands = $derived(open && is_command_start(from.draft()));
		this.args = $derived(
			open ? from.complete_args(from.draft()) : undefined,
		);

		const trigger = $derived(
			open && !this.commands && !this.args
				? /(?:^|\s)(;\S*)$/u.exec(
						from.draft().slice(0, from.caret()),
					)?.[1]
				: undefined,
		);

		// Scan once per picker opening, not once per character.
		const library = $derived(trigger ? from.library?.() : undefined);
		const choices = $derived(library && snippet_options(library));
		this.snippet = $derived(
			trigger && choices ? { ...choices, query: trigger } : undefined,
		);
		this.mention = $derived(
			open && from.files()
				? mention_at(
						from.draft(),
						from.caret(),
						from.mention_command?.(),
					)
				: undefined,
		);
	}
}
