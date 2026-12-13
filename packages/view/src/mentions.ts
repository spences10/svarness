// UTF-16 offsets into the draft, not terminal cells. An unfinished quoted
// path is a completion target, but not yet a reference in the transcript.
function* tokens(text: string) {
	for (const match of text.matchAll(
		/(?:^|\s)@("(?:\\.|[^"\\\n])*"?|[^\s"]*)/gu,
	)) {
		const end = match.index + match[0].length;
		const start = end - match[1].length - 1;
		yield { start, end, raw: match[1] };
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
};

export function mention_at(
	draft: string,
	caret: number,
): Mention | undefined {
	if (draft.trimStart().startsWith('/')) return;

	for (const { start, end } of tokens(draft)) {
		if (caret <= start || caret > end) continue;
		const prefix = draft.slice(start + 1, caret);

		if (closed(prefix)) return;
		const path = unquote(prefix);
		const split = path.lastIndexOf('/') + 1;

		return {
			start,
			end,
			directory: path.slice(0, split),
			query: path.slice(split),
		};
	}
}

export function insert_mention(
	draft: string,
	mention: Mention,
	entry: string,
	browse: boolean,
) {
	const path = mention.directory + entry;
	const quoted = /[\s"]/.test(path);
	const token = '@' + (quoted ? JSON.stringify(path) : path);
	const suffix = draft.slice(mention.end);
	const space = !browse && !/^\s/.test(suffix) ? ' ' : '';
	let shift = 0;

	if (browse && quoted) shift = -1;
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

// Derive history from the conversation, so switching sessions or rewinding
// also switches the recents. Nothing is saved outside the transcript.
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
