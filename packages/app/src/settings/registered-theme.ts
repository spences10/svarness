import {
	syntax_tokens,
	themes,
	type Theme,
} from '@svarness/presentation';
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
	styles: v.optional(
		v.strictObject(
			v.entriesFromList(
				syntax_tokens,
				v.exactOptional(
					v.strictObject({
						bold: v.exactOptional(v.boolean()),
						italic: v.exactOptional(v.boolean()),
					}),
				),
			),
		),
	),
	typography: v.optional(
		v.strictObject({
			family: v.exactOptional(
				v.pipe(
					v.string(),
					v.trim(),
					v.nonEmpty(),
					v.regex(
						/^[^"\\\p{Cc}\p{Zl}\p{Zp}]+$/u,
						'Expected one font family name.',
					),
				),
			),
			weight: v.exactOptional(
				v.pipe(v.number(), v.minValue(1), v.maxValue(1000)),
			),
			ligatures: v.exactOptional(v.boolean()),
		}),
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

	const { base, syntax, styles, typography, markup, ...colors } =
		parsed.output;

	const parent = themes.find((t) => t.name === base);

	if (!parent) throw new Error(`Unknown built-in base: ${base}.`);

	const inherited = { ...parent.styles };

	for (const token of syntax_tokens)
		if (styles?.[token])
			inherited[token] = { ...inherited[token], ...styles[token] };

	return {
		...parent,
		...colors,
		styles: inherited,
		typography: { ...parent.typography, ...typography },
		syntax: { ...parent.syntax, ...syntax },
		markup: { ...parent.markup, ...markup },
	};
}
