export function published_description(value: string | undefined) {
	return value?.trim() || undefined;
}

function doc_field(value: string | undefined) {
	return value
		?.trim()
		.replace(/^(['"])(.*)\1$/, '$2')
		.trim();
}

// Repository docs use single-line fields and indented continuations.
export function parse_doc(source: string) {
	const match = /^---(?=\r?\n)([\s\S]*?)\r?\n---(?:\r?\n|$)/.exec(
		source,
	);

	const fields: Record<string, string> = {};
	let key = '';

	for (const line of match?.[1].split(/\r?\n/) ?? []) {
		const at = line.indexOf(':');

		if (/^\s/.test(line) && key) fields[key] += ' ' + line.trim();
		else if (at > 0) {
			key = line.slice(0, at).trim();
			fields[key] = line.slice(at + 1).trim();
		}
	}

	return {
		title: doc_field(fields.title),
		description: published_description(doc_field(fields.description)),
		body: match ? source.slice(match[0].length) : source,
	};
}
