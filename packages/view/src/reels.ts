import { fact_colors } from './splash/facts.ts';
import { splash_labels } from './wording/splash.ts';

// The capture and the Canvas player use the same pixel and cell grid.
export const reel_viewports = {
	wide: {
		shape: 'wide',
		width: 1280,
		height: 720,
		cols: 112,
		rows: 32,
		cw: 11,
		ch: 21,
	},
	tall: {
		shape: 'tall',
		width: 390,
		height: 640,
		cols: 46,
		rows: 34,
		cw: 8,
		ch: 18,
	},
} as const;

export type ReelViewport =
	(typeof reel_viewports)[keyof typeof reel_viewports];

export type ReelStyle = [
	foreground: string,
	background: string,
	attributes: number,
];

export type ReelRow = [style: number, text: string, cells: number][];

export type ReelPointer = [x: number, y: number, click?: 1];

export type ReelChange = [row: number, spans: ReelRow];

type ReelCursor = [
	x: number,
	y: number,
	color: string,
	style: string,
];

// The first frame contains every row. Later frames only replace changed rows.
export type ReelRecording = ReelViewport & {
	fps: number;
	ticks: number;
	styles: ReelStyle[];
	frames: [
		tick: number,
		changes: ReelChange[],
		cursor: ReelCursor | null,
		pointer: ReelPointer | null,
	][];
};

// The captured gradient contains intermediate colours that aren't palette
// entries. Colour the value spans by column, not by their old RGB values:
// other text in the recording can share those colours.
export function reel_fact_colors(
	recording: ReelRecording,
	theme: Parameters<typeof fact_colors>[1],
) {
	const labels = new Set<string>(Object.values(splash_labels));

	const facts = recording.frames[0][1].flatMap(([, row]) => {
		const index = row.findIndex(([, text]) =>
			labels.has(text.trim()),
		);

		if (index < 0) return [];
		const spans = row.slice(index + 1);

		const value = spans
			.map(([, text]) => text)
			.join('')
			.trimEnd();

		return [{ label: row[index][1], value, spans }];
	});

	const colors = fact_colors(facts, theme);
	const result = new Map<ReelRow[number], string>();

	for (const { spans, value } of facts) {
		let column = 0;

		for (const span of spans) {
			if (column >= value.length) break;
			result.set(span, colors[column]);
			column += span[2];
		}
	}

	return result;
}
