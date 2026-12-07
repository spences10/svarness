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
