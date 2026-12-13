import { expect, test } from 'vite-plus/test';
import {
	chart_bars,
	directives_prompt,
	specs,
	split_list_row,
	tree_lines,
	validate,
} from './index.ts';

test('validate types arguments and applies defaults', () => {
	expect(validate('progress', { value: '3' })).toEqual({
		ok: true,
		args: { value: 3, max: 100 },
	});
	expect(
		validate('progress', { value: '3', max: '5', label: 'Done' }),
	).toEqual({ ok: true, args: { value: 3, max: 5, label: 'Done' } });
	expect(validate('callout', undefined)).toEqual({
		ok: true,
		args: { kind: 'info' },
	});
	expect(validate('check', undefined)).toEqual({
		ok: true,
		args: {},
	});
});

test('validate reports the first problem', () => {
	const error = (name: string, args?: Record<string, unknown>) => {
		const result = validate(name, args);

		return result.ok ? undefined : result.error;
	};

	expect(error('nope')).toBe('unknown directive "nope"');
	expect(error('progress')).toBe('missing required argument "value"');
	expect(error('progress', { value: 'x' })).toBe(
		'value must be a number, got "x"',
	);
	expect(error('callout', { kind: 'loud' })).toContain(
		'kind must be one of info, tip, warning, danger',
	);
	expect(error('callout', { colour: 'red' })).toBe(
		'unknown argument "colour"',
	);
	expect(error('details', { summary: '' })).toBe(
		'missing required argument "summary"',
	);
});

test('the prompt groups public examples by colon count and omits internal ones', () => {
	const [containers, leaves] = directives_prompt.split(
		'Leaves (two colons)',
	);

	expect(containers).toContain('Containers (three colons)');

	for (const spec of specs) {
		if (spec.internal) {
			expect(directives_prompt).not.toContain(`${spec.name}(`);
			continue;
		}

		const container = spec.kind === 'container';
		const section = container ? containers : leaves;
		const marker = container ? ':::' : '::';
		expect(section).toContain(`\n    ${marker}${spec.name}(`);
	}

	expect(directives_prompt).toContain(
		'- callout (container, [kind=info|tip|warning|danger])',
	);
	expect(directives_prompt).toContain(
		'- progress (leaf, value=number [max=number] [label=text])',
	);
	expect(directives_prompt).toContain(
		'Never write ::change, ::check, ::widget, ::skill or ::view',
	);
	expect(directives_prompt.length).toBeLessThan(2500);
});

test('chart rows skip and count non-numeric values, and wait for a value', () => {
	expect(
		chart_bars([
			['a', '3'],
			['b', 'many'],
			['c', '1,200'],
			['d', ''],
			['', '4'],
		]),
	).toEqual({
		bars: [
			{ label: 'a', value: 3 },
			{ label: 'c', value: 1200 },
		],
		skipped: 3,
	});
	expect(
		chart_bars(
			[
				['a', '3'],
				['b', ''],
			],
			true,
		).skipped,
	).toBe(0);
	expect(split_list_row('a: b: 3')).toEqual(['a: b', ' 3']);
	expect(split_list_row('plain')).toEqual(['plain', '']);
});

test('tree lines carry connectors', () => {
	const lines = tree_lines([
		{
			name: 'src/',
			children: [
				{ name: 'a.ts', children: [] },
				{
					name: 'b/',
					children: [{ name: 'c.ts', children: [] }],
				},
			],
		},
		{ name: 'README', children: [] },
	]).map((l) => l.prefix + l.name);

	expect(lines).toEqual([
		'├─ src/',
		'│  ├─ a.ts',
		'│  └─ b/',
		'│     └─ c.ts',
		'└─ README',
	]);
});
