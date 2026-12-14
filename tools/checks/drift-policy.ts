/** Deliberate exceptions. Debt belongs in drift-baseline.json. */
export const button_key_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

export const raw_tag_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

export const renderer_only_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [
	{
		path: 'apps/terminal/src/extensions/user/examples/coding-preferences.ts',
		reason:
			'An example a user copies to ~/.config/svarness/extensions/; it must stay one file.',
	},
];

/** Text the terminal and dashboard write by coincidence. */
export const shared_text_exempt: readonly {
	readonly text: string;
	readonly reason: string;
}[] = [];

/** Names that must be declared in more than one package or exported by multiple files. */
export const declaration_exempt: readonly {
	readonly name: string;
	readonly paths: readonly string[];
	readonly reason: string;
}[] = [];
