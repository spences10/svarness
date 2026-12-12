import { syntax_tokens, themes, type Theme } from '@svarness/view';
import * as v from 'valibot';

const color = v.exactOptional(
	v.pipe(v.string(), v.regex(/^#[\da-f]{6}$/i, 'Expected #RRGGBB.')),
);

const palette_schema = v.strictObject({
	name: v.pipe(
		v.string(),
		v.trim(),
		v.nonEmpty(),
		v.regex(
			/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u,
			'Expected a single-line theme name.',
		),
	),
	base: v.optional(v.string(), themes[0].name),
	...v.entriesFromList(
		[
			'background',
			'surface',
			'text',
			'muted',
			'accent',
			'border',
			'success',
			'warning',
			'danger',
			'user',
		],
		color,
	),
	syntax: v.optional(
		v.strictObject(v.entriesFromList(syntax_tokens, color)),
	),
	markup: v.optional(
		v.strictObject(
			v.entriesFromList(['link', 'list', 'quote', 'code'], color),
		),
	),
});

export function registered_theme(
	input: v.InferInput<typeof palette_schema>,
): Theme {
	const parsed = v.safeParse(palette_schema, input);

	if (!parsed.success) {
		const issue = parsed.issues[0];
		throw new Error(
			`${v.getDotPath(issue) ?? 'theme'}: ${issue.message}`,
		);
	}

	const { base, syntax, markup, ...colors } = parsed.output;
	const parent = themes.find((t) => t.name === base);

	if (!parent) throw new Error(`Unknown built-in base: ${base}.`);

	return {
		...parent,
		...colors,
		syntax: { ...parent.syntax, ...syntax },
		markup: { ...parent.markup, ...markup },
	};
}
