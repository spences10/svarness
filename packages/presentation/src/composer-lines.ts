export const composer_list =
	/^([ \t]*)([-+*]|(\d+)[.)])[ \t]+(\[[ xX]\][ \t]+)?/;

type CodeSpan = {
	start: number;
	end: number;
	marker: string;
	unclosed?: true;
};

// Offsets are UTF-16, relative to the line, and include both delimiters.
function inline_code(line: string): CodeSpan[] {
	const spans: CodeSpan[] = [];
	const ticks = [...line.matchAll(/`+/g)];

	for (let i = 0; i < ticks.length; i++) {
		const open = ticks[i];
		let j = i + 1;

		while (j < ticks.length && ticks[j][0] !== open[0]) j++;

		if (j === ticks.length) {
			spans.push({
				start: open.index,
				end: line.length,
				marker: open[0],
				unclosed: true,
			});
			break;
		}

		spans.push({
			start: open.index,
			end: ticks[j].index + open[0].length,
			marker: open[0],
		});
		i = j;
	}

	return spans;
}

export function opening_fence(line: string) {
	const open = /^ {0,3}(`{3,})([^`]*)$/.exec(line);

	if (open) return { marker: open[1], info: open[2].trim() };
}

export function closing_fence(line: string, marker: string) {
	const close = /^ {0,3}(`{3,})[ \t]*$/.exec(line);

	return !!close && close[1].length >= marker.length;
}

export type ComposerLine = {
	text: string;
	start: number;
	kind: 'text' | 'open' | 'code' | 'close';
	marker?: string;
	language?: string;
	inline: CodeSpan[];
};

export function composer_lines(
	text: string,
	language?: string,
): ComposerLine[] {
	let fence: { marker: string; language?: string } | undefined;
	let start = 0;

	return text.split('\n').map((line): ComposerLine => {
		const row = { start, text: line };
		start += line.length + 1;

		if (language)
			return { ...row, kind: 'code', language, inline: [] };

		if (fence) {
			const kind = closing_fence(line, fence.marker)
				? 'close'
				: 'code';

			const result: ComposerLine = {
				...row,
				...fence,
				kind,
				inline: [],
			};

			if (kind === 'close') fence = undefined;

			return result;
		}

		const open = opening_fence(line);

		if (!open)
			return { ...row, kind: 'text', inline: inline_code(line) };

		fence = {
			marker: open.marker,
			language: open.info.split(/\s+/, 1)[0] || undefined,
		};

		return { ...row, ...fence, kind: 'open', inline: [] };
	});
}
