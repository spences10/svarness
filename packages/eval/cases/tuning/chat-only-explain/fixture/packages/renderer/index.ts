// Turns a tree of blocks into HTML.
export function render(blocks: { text: string }[]): string {
	return blocks.map((block) => `<p>${block.text}</p>`).join('\n');
}
