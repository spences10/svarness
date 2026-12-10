// What the rewind panel offers for the selected turn: the key, what it says,
// and the action it asks for. Enter is the first.
export const rewind_actions = [
	{
		key: 'Enter',
		label: 'Rewind conversation + files',
		action: 'files',
	},
	{ key: 'c', label: 'Conversation only', action: 'conversation' },
	{ key: 'b', label: 'Branch from here', action: 'branch' },
] as const;

// The union of the actions above.
export type RewindChoice = (typeof rewind_actions)[number]['action'];

// A line of text on one line, ending in an ellipsis when it is longer than
// `width`.
export function clip_line(text: string, width: number): string {
	const line = text.replace(/\s+/g, ' ').trim();

	return line.length > width ? line.slice(0, width - 1) + '…' : line;
}
