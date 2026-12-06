// The messages between the page and a view frame. No DOM or runtime
// dependencies, so the frame, the page and the tests share it.

export type RenderMessage = {
	type: 'render';
	data: unknown;
	theme_vars: Record<string, string>;
};

export type SizeMessage = { type: 'size'; height: number };

// Tallest a view frame grows, in CSS pixels.
export const max_frame_height = 4000;
const max_vars = 64;
const var_name = /^--[a-z][a-z0-9-]{0,39}$/;

// A colour or similar: no quotes, semicolons, braces, backslashes or url().
const var_value = /^[#a-zA-Z0-9 ().,%-]{1,64}$/;

// What the frame accepts: a render message with plain string CSS variables.
// Unknown shapes and odd variable names or values are dropped.
export function parse_render(
	value: unknown,
): RenderMessage | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		return undefined;
	const record = value as Record<string, unknown>;

	if (record.type !== 'render') return undefined;
	const vars: Record<string, string> = {};
	const given = record.theme_vars;

	if (given && typeof given === 'object' && !Array.isArray(given))
		for (const [name, color] of Object.entries(given).slice(
			0,
			max_vars,
		))
			if (
				var_name.test(name) &&
				typeof color === 'string' &&
				var_value.test(color) &&
				!/url\s*\(/i.test(color)
			)
				vars[name] = color;

	return { type: 'render', data: record.data, theme_vars: vars };
}

// The height a size message asks for, clamped; undefined for anything else.
export function parse_size(value: unknown): number | undefined {
	if (!value || typeof value !== 'object' || Array.isArray(value))
		return undefined;
	const record = value as Record<string, unknown>;

	if (
		record.type !== 'size' ||
		typeof record.height !== 'number' ||
		!Number.isFinite(record.height)
	)
		return undefined;

	return Math.min(
		max_frame_height,
		Math.max(0, Math.ceil(record.height)),
	);
}

// For the page: the height to set, only for a size message from that frame.
export function frame_height(
	event: { source: unknown; data: unknown },
	frame: unknown,
): number | undefined {
	if (!frame || event.source !== frame) return undefined;

	return parse_size(event.data);
}
