import type { ChatMessage, ReplyEvent } from './contracts.ts';

// Where a reply shows its edits, commands and check. The conversation appends
// one at the moment the change, command or check result is recorded; the model
// never writes them. A marker only counts when the message has that change (or
// a check), so a marker the model writes itself renders as nothing. Each
// counts once.
export const change_marker = (index: number) =>
	`\n\n::change(index=${index})\n\n`;

export const check_marker = '\n\n::check\n\n';

export const widget_marker = (id: number) =>
	`\n\n::widget(id=${id})\n\n`;

// Names keep only characters a skill name may hold, so the marker stays one line.
export const skill_marker = (name: string) =>
	`\n\n::skill(name="${name.replace(/[^\w.-]/g, '')}")\n\n`;

// Skills are part of the transcript. Ordinary reads only mark a position
// in the live reply, without adding paths to saved or replayed text.
export function record_read(
	reply: ChatMessage,
	event: Extract<ReplyEvent, { type: 'skill' | 'read' }>,
) {
	if (event.type === 'skill') {
		reply.text += skill_marker(event.name);

		return;
	}

	reply.reads ??= [];
	reply.reads.push({
		at: reply.text.length,
		path: event.path,
		failed: event.failed,
	});
}

export const view_marker = (index: number) =>
	`\n\n::view(index=${index})\n\n`;

// Keep closed fences whole so literal examples cannot become markers or
// notes. An unmatched opener must not swallow later activity while streaming.
export function transcript_lines(text: string) {
	const lines = text.split('\n');
	const result: string[] = [];

	for (let i = 0; i < lines.length; i++) {
		const open = /^ {0,3}(`{3,}(?=[^`]*$)|~{3,})/.exec(lines[i])?.[1];

		if (!open) {
			result.push(lines[i]);
			continue;
		}

		const start = i;

		while (++i < lines.length) {
			const close = /^ {0,3}(`{3,}|~{3,})[ \t]*\r?$/.exec(lines[i]);

			if (close?.[1].startsWith(open)) break;
		}

		if (i === lines.length) return result.concat(lines.slice(start));
		result.push(lines.slice(start, i + 1).join('\n'));
	}

	return result;
}

// Skills the model loaded, from the markers in its replies, in order.
export function loaded_skills(messages: readonly ChatMessage[]) {
	const names = new Set<string>();

	for (const { role, text } of messages) {
		if (role !== 'assistant' || !text.includes('::skill(')) continue;

		for (const line of transcript_lines(text)) {
			const match = /^::skill\(name="([^"]+)"\)\r?$/.exec(line);

			if (match) names.add(match[1]);
		}
	}

	return [...names];
}
