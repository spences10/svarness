import { composer_lines } from './composer-lines.ts';
import type { MentionTarget } from './mention-search.ts';

function* tokens(text: string) {
	if (!text.includes('@')) return;

	for (const line of composer_lines(text)) {
		if (line.kind !== 'text') continue;
		const pattern = /(?:^|\s)@("(?:\\.|[^"\\\n])*"?|[^\s"]*)/gu;
		let match;

		while ((match = pattern.exec(line.text))) {
			const end = pattern.lastIndex;
			const start = end - match[1].length - 1;

			const code = line.inline.find(
				(span) => start >= span.start && start < span.end,
			);

			if (code) {
				// A quoted example can otherwise consume the rest of the line.
				pattern.lastIndex = code.end;
				continue;
			}

			yield {
				start: line.start + start,
				end: line.start + end,
				raw: match[1],
			};
		}
	}
}

const closed = (raw: string) => /^"(?:\\.|[^"\\])*"$/u.test(raw);

const unquote = (raw: string) =>
	raw.startsWith('"')
		? raw
				.slice(1, closed(raw) ? -1 : undefined)
				.replace(/\\(["\\])/g, '$1')
		: raw;

export type Mention = {
	start: number;
	end: number;
	directory: string;
	query: string;
	scoped?: boolean;
};

export function mention_at(
	draft: string,
	caret: number,
	mention_command?: string,
): Mention | undefined {
	const command = draft.trimStart().startsWith('/');

	if (command && !mention_command) return;

	for (const { start, end } of tokens(draft)) {
		if (caret <= start || caret > end) continue;

		if (command && draft.slice(0, start).trim() !== mention_command)
			return;
		const prefix = draft.slice(start + 1, caret);

		if (closed(prefix)) return;
		const path = unquote(prefix);
		const split = path.lastIndexOf('/') + 1;

		return {
			start,
			end,
			directory: path.slice(0, split),
			query: path.slice(split),
			...(command && { scoped: true }),
		};
	}
}

export const mention_token = (name: string) =>
	'@' + (/[\s"]/.test(name) ? JSON.stringify(name) : name);

export type DirectAddress = {
	start: number;
	token: string;
	target: MentionTarget;
};

export function addressed_command(
	target: Extract<MentionTarget, { command: string }>,
	body: string,
) {
	return target.command + ' @' + target.name + ' ' + body;
}

export function address_draft(
	draft: string,
	mention: Mention,
	target: MentionTarget,
) {
	if (
		'send' in target ||
		(!mention.scoped && draft.slice(0, mention.start).trim())
	) {
		const next = insert_mention(draft, mention, target.name, false);

		const address: DirectAddress = {
			start: mention.start,
			token: mention_token(target.name),
			target,
		};

		return { ...next, address };
	}

	const prefix = addressed_command(target, '');

	return {
		text: prefix + draft.slice(mention.end).trimStart(),
		caret: prefix.length,
		address: undefined,
	};
}

export function update_address(
	address: DirectAddress,
	previous: string,
	draft: string,
) {
	const { start, token } = address;
	// An edit before the selected token shifts it along with the unchanged tail.
	const tail = previous.slice(start);

	const at =
		tail.startsWith(token) && draft.endsWith(tail)
			? draft.length - tail.length
			: start;

	for (const part of tokens(draft)) {
		if (part.start === at && draft.slice(at, part.end) === token)
			return at === start ? address : { ...address, start: at };
	}
}

export function message_body(draft: string, address: DirectAddress) {
	const head = draft.slice(0, address.start);
	const tail = draft.slice(address.start + address.token.length);

	return (
		head +
		(head.endsWith(' ') && tail.startsWith(' ')
			? tail.slice(1)
			: tail)
	);
}

export function insert_mention(
	draft: string,
	mention: Mention,
	entry: string,
	browse: boolean,
) {
	const path = mention.directory + entry;
	const token = mention_token(path);
	const suffix = draft.slice(mention.end);
	const space = !browse && !/^\s/.test(suffix) ? ' ' : '';
	let shift = 0;

	if (browse && token.startsWith('@"')) shift = -1;
	else if (!browse && (space || suffix.startsWith(' '))) shift = 1;

	return {
		text: draft.slice(0, mention.start) + token + space + suffix,
		caret: mention.start + token.length + shift,
	};
}

export function mention_parts(text: string) {
	const parts: { text: string; path?: string }[] = [];
	let offset = 0;

	for (const { start, end, raw } of tokens(text)) {
		if (!raw || (raw.startsWith('"') && !closed(raw))) continue;

		if (start > offset)
			parts.push({ text: text.slice(offset, start) });
		parts.push({ text: text.slice(start, end), path: unquote(raw) });
		offset = end;
	}

	if (offset < text.length) parts.push({ text: text.slice(offset) });

	return parts;
}

export type MentionMessage = {
	role: string;
	text: string;
	changes?: readonly { path: string; status: string }[];
};

export function recent_mentions(messages: readonly MentionMessage[]) {
	const paths = new Set<string>();

	for (let i = messages.length - 1; i >= 0 && paths.size < 12; i--) {
		const message = messages[i];

		if (message.role === 'user') {
			for (const part of mention_parts(message.text).reverse())
				if (part.path) paths.add(part.path);
		}

		for (const change of message.changes ?? [])
			if (change.status === 'applied') paths.add(change.path);
	}

	return [...paths].slice(0, 12);
}
