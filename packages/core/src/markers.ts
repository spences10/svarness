import type { ChatMessage, ReplyEvent } from '@svarness/domain';

export const change_marker = (index: number) =>
	`\n\n::change(index=${index})\n\n`;

export const check_marker = '\n\n::check\n\n';

export const widget_marker = (id: number) =>
	`\n\n::widget(id=${id})\n\n`;

export const skill_marker = (name: string) =>
	`\n\n::skill(name="${name.replace(/[^\w.-]/g, '')}")\n\n`;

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
