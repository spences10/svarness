import type { ChatMessage, ReplyEvent } from '@svarness/domain';
import { thinking_positions } from './thinking-time.ts';

const indexed_marker = (name: string) => (index: number) =>
	`\n\n::${name}(index=${index})\n\n`;

export const change_marker = indexed_marker('change');
export const command_marker = indexed_marker('command');
export const view_marker = indexed_marker('view');
const read_marker = indexed_marker('read');
const thinking_marker = indexed_marker('thinking');

export const check_marker = '\n\n::check\n\n';

export const widget_marker = (id: number) =>
	`\n\n::widget(id=${id})\n\n`;

export const skill_marker = (name: string) =>
	`\n\n::skill(name="${name.replace(/[^\w.-]/g, '')}")\n\n`;

export function record_read(
	reply: ChatMessage,
	event: Extract<
		ReplyEvent,
		{ type: 'skill' | 'read' | 'tool_images' }
	>,
) {
	if (event.type === 'skill') {
		reply.text += skill_marker(event.name);

		return;
	}

	const { type: _, ...activity } = event;

	// A result index is relative to the round about to be appended.
	if ('result' in activity)
		activity.result += reply.tool_context?.messages.length ?? 0;

	reply.reads ??= [];
	reply.reads.push({ at: reply.text.length, ...activity });
}

// Merge display-only activity without changing the transcript sent to the model.
export function with_activity_markers(
	text: string,
	reads: ChatMessage['reads'] = [],
	thinking: ChatMessage['thinking'],
) {
	const blocks = thinking_positions(thinking);

	if (!reads.length && !blocks.length) return text;
	let result = '';
	let start = 0;
	let read = 0;

	function insert(at: number, marker: string) {
		result += text.slice(start, at) + marker;
		start = at;
	}

	function insert_reads(count: number) {
		for (; read < count && read < reads.length; read++)
			insert(reads[read].at, read_marker(read));
	}

	for (const [index, block] of blocks.entries()) {
		insert_reads(block.reads);
		insert(block.at, thinking_marker(index));
	}

	insert_reads(reads.length);

	return result + text.slice(start);
}

const marker =
	/^(::(?:(?:command|change|view)\(index=\d+\)|check|widget\(id=\d+\)))[ \t]*(\r?)$/;

export function note_marker(line: string) {
	const match = marker.exec(line);

	if (!match) return;

	return {
		key: match[1].replace(/=0+(?=\d)/, '='),
		command: match[1].startsWith('::command'),
		ending: match[2],
	};
}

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
