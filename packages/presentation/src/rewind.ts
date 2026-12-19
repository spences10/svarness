import { cut_to } from './format.ts';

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
	return cut_to(text.replace(/\s+/g, ' ').trim(), width);
}
