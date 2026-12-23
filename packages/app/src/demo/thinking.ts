import type { Step } from './step.ts';

export const thinking: Step = async ({ think, say, head, next }) => {
	await think('**Looking at what the user asked**\n', 900);
	await think(
		'They want to see the Thinking block, so I’ll show where to find it.\n',
		900,
	);
	await think('Checking how to open the history.\n', 600);
	await head();
	await say(
		[
			'While I was thinking, the composer showed a timer and the latest heading from my reasoning.',
			'',
			'Try: press Ctrl+T to see my reasoning above this answer, or to watch it while I think. Click its heading to fold one block, or press Ctrl+T again to hide the history.',
			'',
			'This demo is scripted. With a live model, you only see reasoning if the model sends it. F2 → Thinking sets how much it reasons.',
			'',
			next(),
		].join('\n'),
	);
};
