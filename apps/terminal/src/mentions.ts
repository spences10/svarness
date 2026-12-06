// Offsets here are UTF-16 indices into the composer's plainText, not terminal cells.
export function mention_at(draft: string, caret: number) {
	if (draft.trimStart().startsWith('/')) return;

	for (const match of draft.matchAll(
		/(?:^|\s)@(?:"(?:\\.|[^"\\\n])*"?|[^\s"]*)/gu,
	)) {
		const start = match.index + match[0].indexOf('@');
		const end = match.index + match[0].length;

		if (caret <= start || caret > end) continue;
		const prefix = draft.slice(start + 1, caret);

		if (
			prefix.startsWith('"') &&
			/(?:^|[^\\])"$/.test(prefix.slice(1))
		)
			return;
		const path = prefix.replace(/^"/, '').replace(/\\"/g, '"');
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
	mention: NonNullable<ReturnType<typeof mention_at>>,
	entry: string,
) {
	const path = mention.directory + entry;
	const quoted = /[\s"]/.test(path);
	const token = '@' + (quoted ? JSON.stringify(path) : path);
	const directory = entry.endsWith('/');
	const suffix = draft.slice(mention.end);
	const space = !directory && !/^\s/.test(suffix) ? ' ' : '';

	// Inside the closing quote of a directory; after a space otherwise.
	let shift = 0;

	if (directory) shift = quoted ? -1 : 0;
	else if (space || suffix.startsWith(' ')) shift = 1;

	return {
		text: draft.slice(0, mention.start) + token + space + suffix,
		caret: mention.start + token.length + shift,
	};
}
