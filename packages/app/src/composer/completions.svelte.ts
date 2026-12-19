import { is_command_start, mention_at } from '@svarness/presentation';
import type { completion_at } from '../commands/completion.ts';

export type CompletionSources = {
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

	get visible() {
		return this.commands || !!this.args || !!this.mention;
	}

	constructor(from: CompletionSources) {
		const open = $derived(
			!from.blocked() && from.draft() !== from.dismissed(),
		);

		this.commands = $derived(open && is_command_start(from.draft()));
		this.args = $derived(
			open ? from.complete_args(from.draft()) : undefined,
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
