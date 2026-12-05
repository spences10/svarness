// 3s ago, 2m ago, 1h ago.
export function ago(from: number, at: number) {
	const seconds = Math.max(0, Math.floor((at - from) / 1000));
	if (seconds < 60) return `${seconds}s ago`;
	const minutes = Math.floor(seconds / 60);
	if (minutes < 60) return `${minutes}m ago`;
	return `${Math.floor(minutes / 60)}h ago`;
}

// 1234 -> 1.2k, 85 -> 85.
export const compact = (n: number) =>
	n < 1000 ? String(n) : `${(n / 1000).toFixed(n < 10_000 ? 1 : 0)}k`;
export const money = (usd: number) =>
	`$${usd < 0.01 ? usd.toFixed(4) : usd.toFixed(2)}`;
export const seconds = (ms: number) => `${(ms / 1000).toFixed(1)}s`;

// A link is only a link when it goes somewhere the page may open.
export function safe_href(href: unknown): string | undefined {
	if (typeof href !== 'string') return undefined;
	try {
		const url = new URL(href);
		return ['http:', 'https:', 'mailto:'].includes(url.protocol)
			? href
			: undefined;
	} catch {
		return undefined;
	}
}

export function bar_widths(values: readonly number[]) {
	const high = Math.max(0, ...values);
	return values.map((v) => (high > 0 ? Math.max(0, v) / high : 0));
}

// Points of a sparkline in a `width` x `height` box.
export function sparkline_points(
	values: readonly number[],
	width: number,
	height: number,
) {
	if (!values.length) return '';
	const low = Math.min(...values);
	const high = Math.max(...values);
	return values
		.map((v, i) => {
			const x =
				values.length === 1
					? width / 2
					: (i / (values.length - 1)) * width;
			const y =
				high === low
					? height / 2
					: height - ((v - low) / (high - low)) * height;
			return `${x.toFixed(1)},${y.toFixed(1)}`;
		})
		.join(' ');
}
