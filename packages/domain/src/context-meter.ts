export type ContextMeter = {
	used: number;
	window: number;
	percent: number;
	warn: boolean;
};

// One part of what fills the context, as an estimate scaled to the last
// request's real input count.
export type ContextPart = {
	label: string;
	tokens: number;
};

export type ContextBreakdown = {
	// The last request's input tokens: input, cache read and cache write.
	used: number;
	window?: number;
	// What the estimates added up to before they were scaled to `used`.
	estimated: number;
	// Largest first.
	parts: ContextPart[];
};
