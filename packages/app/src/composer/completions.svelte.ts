import { is_command_start, mention_at } from '@svarness/presentation';

export type CompletionSources<W> = {
	draft: () => string;
	caret: () => number;
	dismissed: () => string;
	blocked: () => boolean;
	watch: (draft: string) => W | undefined;
	files: () => boolean;
	mention_command?: () => string | undefined;
};

export class Completions<W> {
	commands: boolean;
	watching: W | undefined;
	mention: ReturnType<typeof mention_at>;

	get visible() {
		return this.commands || !!this.watching || !!this.mention;
	}

	constructor(from: CompletionSources<W>) {
		const open = $derived(
			!from.blocked() && from.draft() !== from.dismissed(),
		);

		this.commands = $derived(open && is_command_start(from.draft()));
		this.watching = $derived(
			open ? from.watch(from.draft()) : undefined,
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
