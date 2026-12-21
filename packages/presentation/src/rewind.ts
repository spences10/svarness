import { clip_text } from './code-lines.ts';
import type { TextWidth } from './markdown/text.ts';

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

export function clip_line(
	text: string,
	width: number,
	measure: TextWidth,
): string {
	return clip_text(text.replace(/\s+/g, ' ').trim(), width, measure);
}
