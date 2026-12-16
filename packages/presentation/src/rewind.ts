export const rewind_actions = [
	{
		key: 'Enter',
		label: 'Rewind conversation + files',
		action: 'files',
	},
	{ key: 'c', label: 'Conversation only', action: 'conversation' },
	{ key: 'b', label: 'Branch from here', action: 'branch' },
] as const;

export type RewindChoice = (typeof rewind_actions)[number]['action'];

export function clip_line(text: string, width: number): string {
	const line = text.replace(/\s+/g, ' ').trim();

	return line.length > width ? line.slice(0, width - 1) + '…' : line;
}
