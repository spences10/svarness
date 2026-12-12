import type { ChatMessage } from './contracts.ts';

// Where a reply shows its edits, commands and check. The conversation appends
// one at the moment the change, command or check result is recorded; the model
// never writes them. A marker only counts when the message has that change (or
// a check), so a marker the model writes itself renders as nothing. Each
// counts once.
export const change_marker = (index: number) =>
	`\n\n::change(index=${index})\n\n`;

export const check_marker = '\n\n::check\n\n';

// The turn-end report is also stored as readable Markdown in saved replies.
export const diagnostics_heading =
	'Language server diagnostics for the changed files:';

export const widget_marker = (id: number) =>
	`\n\n::widget(id=${id})\n\n`;

// Names keep only characters a skill name may hold, so the marker stays one line.
export const skill_marker = (name: string) =>
	`\n\n::skill(name="${name.replace(/[^\w.-]/g, '')}")\n\n`;

export const view_marker = (index: number) =>
	`\n\n::view(index=${index})\n\n`;

// Skills the model loaded, from the markers in its replies, in order.
export function loaded_skills(messages: readonly ChatMessage[]) {
	const names = messages.flatMap((m) =>
		m.role === 'assistant'
			? [...m.text.matchAll(/^::skill\(name="([^"]+)"\)$/gm)].map(
					(match) => match[1],
				)
			: [],
	);

	return [...new Set(names)];
}
