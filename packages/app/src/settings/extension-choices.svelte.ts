import type { SettingsStore } from '@svarness/settings';
import { SvelteSet } from 'svelte/reactivity';
import * as v from 'valibot';

const setting_text = v.pipe(
	v.string(),
	v.regex(/\S/, 'Expected non-blank text.'),
	v.regex(/^[^\p{Cc}\p{Zl}\p{Zp}]+$/u, 'Expected a single line.'),
);

const extension_choice_schema = v.strictObject({
	key: setting_text,
	label: setting_text,
	hint: setting_text,
	options: v.pipe(
		v.array(
			v.strictObject({ value: setting_text, label: setting_text }),
		),
		v.readonly(),
	),
	default: setting_text,
});

export type ExtensionChoiceRow = {
	kind: 'extension';
	id: string;
	key: string;
	label: string;
	hint: string;
	readonly value: string;
	cycle(step: number): void;
};

// One file's choices. The getters work during setup, but F2 sees nothing
// until the whole file has loaded successfully.
export function extension_choices(
	id: string,
	store: SettingsStore | undefined,
	publish: (rows: readonly ExtensionChoiceRow[]) => void,
) {
	const rows: ExtensionChoiceRow[] = [];

	function register(
		input: v.InferOutput<typeof extension_choice_schema>,
	): () => string {
		const field = v.parse(extension_choice_schema, input);
		const { label, options } = field;
		const key = `extension-setting:${JSON.stringify([id, field.key])}`;

		if (rows.some((row) => row.key === key))
			throw new Error(`Duplicate setting key: ${field.key}.`);

		const values = options.map((option) => option.value);

		if (new SvelteSet(values).size !== values.length)
			throw new Error(`Duplicate option value for ${field.key}.`);

		const fallback = values.indexOf(field.default);

		if (fallback < 0)
			throw new Error(
				`No option matches the default for ${field.key}.`,
			);

		const saved = values.indexOf(store?.getSetting(key) ?? '');
		let at = $state(saved < 0 ? fallback : saved);

		rows.push({
			kind: 'extension',
			id,
			key,
			label: `  ${label}`,
			hint: `${field.hint} (${id})`,
			get value() {
				return options[at].label;
			},
			cycle(step) {
				const next = (at + step + options.length) % options.length;
				store?.setSetting(key, values[next]);
				at = next;
			},
		});

		return () => values[at];
	}

	return { register, publish: () => publish([...rows]) };
}
