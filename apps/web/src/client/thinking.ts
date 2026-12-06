export function elapsed_text(ms: number) {
	const seconds = Math.floor(ms / 1000);

	return seconds < 60
		? `${seconds}s`
		: `${Math.floor(seconds / 60)}m ${seconds % 60}s`;
}

// The last non-empty line of the reasoning, on one line.
export function latest_line(text: string) {
	return (
		text
			.split('\n')
			.findLast((line) => line.trim())
			?.replace(/\s+/g, ' ')
			.trim() ?? ''
	);
}
