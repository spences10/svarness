// A command and its arguments, including line breaks within the arguments.
export function slash_parts(text: string) {
	const [, label, args = ''] = /^(\/\S*)(?:\s+([\s\S]*))?$/.exec(
		text.trim(),
	)!;

	return { label, args };
}
