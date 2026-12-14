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
