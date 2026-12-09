import type { Step } from './step.ts';

export const thinking: Step = async ({ think, say, head, next }) => {
	// Reasoning comes first, as it does from a live model. The pauses let the
	// block's timer count while it is open.
	await think('**Looking at what the user asked**\n', 900);
	await think(
		'They want to see the Thinking block, so I should stream some reasoning before I answer.\n',
		900,
	);
	await think(
		'A collapsed block shows a timer and my latest line; opening it shows all of this as Markdown.\n',
		600,
	);
	await head();
	await say(
		[
			'The Thinking block above is the reasoning I streamed before this answer. Collapsed, it shows `Thinking…` with a timer while it runs, then `Thought for` and the time, with the latest line of reasoning.',
			'',
			'- Click its header, or the chevron, to open or close that block.',
			'- Ctrl+T opens or closes every thinking block.',
			'- The browser twin has the same block.',
			'',
			'A live model sends its own reasoning, and only if it has any. The Thinking level (Off to Max) is a setting: F2, for reasoning models. This scripted model streams it to show you the block.',
			'',
			'Try: press Ctrl+T now, then again to close it.',
			'',
			next(),
		].join('\n'),
	);
};
