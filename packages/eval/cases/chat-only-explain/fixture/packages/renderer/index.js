// Turns a tree of blocks into HTML.
export function render(blocks) {
	return blocks.map((block) => `<p>${block.text}</p>`).join('\n');
}
