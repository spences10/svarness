import { mention_at } from './mentions.ts';

export type CompletionSources<W, L> = {
	draft: () => string;
	caret: () => number;
	// The draft a picker was dismissed on; it stays closed until it changes.
	dismissed: () => string;
	// A command runs or a panel is up: no picker opens.
	blocked: () => boolean;
	// What the draft completes to for `/watch` and agent names.
	watch: (draft: string) => W | undefined;
	list_files: (directory: string) => L | undefined;
};

// Which picker the draft calls for: the slash commands, a watch or agent
// completion, or an @ file mention with its directory listing.
export class Completions<W, L> {
	commands: boolean;
	watching: W | undefined;
	mention: ReturnType<typeof mention_at>;
	directory: string | undefined;
	listing: L | undefined;

	get visible() {
		return this.commands || !!this.watching || !!this.listing;
	}

	// The deriveds are set here so they can read `from`.
	constructor(from: CompletionSources<W, L>) {
		const open = $derived(
			!from.blocked() && from.draft() !== from.dismissed(),
		);

		this.commands = $derived(open && /^\/\S*$/.test(from.draft()));
		this.watching = $derived(
			open ? from.watch(from.draft()) : undefined,
		);

		this.mention = $derived(
			open ? mention_at(from.draft(), from.caret()) : undefined,
		);

		this.directory = $derived(this.mention?.directory);

		this.listing = $derived(
			this.directory !== undefined
				? from.list_files(this.directory || '.')
				: undefined,
		);
	}
}
