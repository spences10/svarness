// Turns markdown text into a tree of blocks.
export function parse(text) {
	return text
		.split('\n\n')
		.map((block) => ({ type: 'paragraph', text: block }));
}
