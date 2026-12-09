import { expect, test } from 'vite-plus/test';
import {
	frame_height,
	max_frame_height,
	parse_render,
	parse_size,
} from './protocol.ts';

test('the page takes a size only from its own frame and only in the right shape', () => {
	const frame = {};
	const other = {};

	const from = (source: unknown, data: unknown) =>
		frame_height({ source, data }, frame);

	expect(from(frame, { type: 'size', height: 120.2 })).toBe(121);
	expect(from(other, { type: 'size', height: 120 })).toBeUndefined();
	expect(from(null, { type: 'size', height: 120 })).toBeUndefined();
	expect(
		frame_height(
			{ source: undefined, data: { type: 'size', height: 1 } },
			undefined,
		),
	).toBeUndefined();

	for (const data of [
		null,
		'size',
		[],
		{ type: 'size' },
		{ type: 'size', height: '120' },
		{ type: 'size', height: NaN },
		{ type: 'size', height: Infinity },
		{ type: 'render', height: 10 },
	])
		expect(from(frame, data)).toBeUndefined();
	expect(from(frame, { type: 'size', height: -5 })).toBe(0);
	expect(from(frame, { type: 'size', height: 1e9 })).toBe(
		max_frame_height,
	);
	expect(parse_size({ type: 'size', height: 4000 })).toBe(4000);
});

test('the frame takes render messages and drops odd CSS variables', () => {
	expect(parse_render(null)).toBeUndefined();
	expect(parse_render({ type: 'size' })).toBeUndefined();
	expect(parse_render([{ type: 'render' }])).toBeUndefined();
	expect(
		parse_render({
			type: 'render',
			data: { a: 1 },
			theme_vars: {
				'--text': '#eef3fa',
				'--muted': 'rgb(1, 2, 3)',
				'--bad;': '#fff',
				color: 'red',
				'--img': 'url(http://x)',
				'--quote': '"x"',
				'--brace': '}body{',
				'--num': 3,
			},
		}),
	).toEqual({
		type: 'render',
		data: { a: 1 },
		theme_vars: { '--text': '#eef3fa', '--muted': 'rgb(1, 2, 3)' },
	});
	expect(parse_render({ type: 'render', theme_vars: 'x' })).toEqual({
		type: 'render',
		data: undefined,
		theme_vars: {},
	});
});
