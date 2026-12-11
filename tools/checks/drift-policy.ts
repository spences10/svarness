/**
 * Deliberate exceptions to the drift checks (drift.ts), each with its
 * reason. Debt waiting to be fixed, including names to rename, is
 * recorded in drift-baseline.json instead.
 */

/**
 * Browser-twin components whose buttons need not name a key
 * (buttons.ts), each with why no key can stand for them.
 */
export const button_key_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [];

/**
 * Components outside an app's primitives/ folder that may write raw
 * renderer elements (raw-tags.ts), each with why they cannot use the
 * primitives.
 */
export const raw_tag_exempt: readonly {
	readonly path: string;
	readonly reason: string;
}[] = [
	{
		path: 'apps/web/src/client/test/click-box.svelte',
		reason:
			'a test-only stand-in for the Box primitive, passed to set_primitives',
	},
];

/**
 * App files with no renderer or host code that may stay in the app
 * (renderer-only.ts), each with why they cannot move to a package.
 */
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

/** Text both apps write by coincidence (shared-text.ts), with why. */
export const shared_text_exempt: readonly {
	readonly text: string;
	readonly reason: string;
}[] = [];

/**
 * Names declared in more than one package, or exported from more than
 * one file, where the shared name is right and renaming would be wrong
 * (declarations.ts): a stand-in named for what it stands in for, or a
 * name a convention requires. Different things that merely share a
 * name are debt to rename in drift-baseline.json, not here. Each entry
 * covers the files listed; the same name anywhere else is reported.
 */
export const declaration_exempt: readonly {
	readonly name: string;
	readonly paths: readonly string[];
	readonly reason: string;
}[] = [
	{
		name: 'Conversation',
		paths: [
			'apps/reels/src/stage/conversation.ts',
			'packages/core/src/conversation.svelte.ts',
		],
		reason:
			"the reels stage's scripted snapshot source, standing in for core's conversation state",
	},
	{
		name: 'ask_user',
		paths: [
			'apps/terminal/src/extensions/ask-user/index.ts',
			'apps/web/src/client/extensions/ask-user/index.ts',
		],
		reason:
			"an extension's terminal half and page half, each named for the extension (docs/extensions.md)",
	},
	{
		name: 'talk',
		paths: [
			'apps/terminal/src/extensions/talk/index.ts',
			'apps/web/src/client/extensions/talk/index.ts',
		],
		reason:
			"an extension's terminal half and page half, each named for the extension (docs/extensions.md)",
	},
	{
		name: 'scene',
		paths: [
			'apps/reels/src/scenes/components/scene.ts',
			'apps/reels/src/scenes/queue/scene.ts',
			'apps/reels/src/scenes/review/scene.ts',
			'apps/reels/src/scenes/shell/scene.ts',
			'apps/reels/src/scenes/showreel/scene.ts',
			'apps/reels/src/scenes/skills/scene.ts',
			'apps/reels/src/scenes/thinking/scene.ts',
			'apps/reels/src/scenes/widgets/scene.ts',
		],
		reason: "each reel's folder exports its script as `scene`",
	},
];
