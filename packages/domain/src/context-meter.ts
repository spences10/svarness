export type ContextMeter = {
	used: number;
	window: number;
	percent: number;
	warn: boolean;
};

export type ContextPart = {
	label: string;
	tokens: number;
};

export type ContextBreakdown = {
	used: number;
	window?: number;
	estimated: number;
	parts: ContextPart[];
};
