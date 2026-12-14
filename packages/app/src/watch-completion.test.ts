import type { WidgetSourceInfo } from '@svarness/domain';
import { expect, test } from 'vite-plus/test';
import {
	apply_completion,
	find_source,
	parse_watch,
	watch_completion,
} from './watch-completion.ts';

const sources: WidgetSourceInfo[] = [
	{
		name: 'file',
		description: '',
		args: {
			path: { type: 'string', required: true, description: '' },
		},
	},
	{
		name: 'usage',
		description: '',
		args: { scope: { type: 'string', description: '' } },
	},
	{ name: 'git_status', description: '', args: {} },
];

test('/watch takes a unique name prefix or an alias for a source', () => {
	expect(parse_watch('git', sources)).toEqual({
		source: 'git_status',
		args: {},
	});
	expect(parse_watch('status', sources).source).toBe('git_status');
	expect(parse_watch('f greet.ts', sources)).toEqual({
		source: 'file',
		args: { path: 'greet.ts' },
	});
	expect(parse_watch('u scope=workspace', sources).source).toBe(
		'usage',
	);
});

test('a prefix that fits several sources resolves to none', () => {
	const many = [...sources, { ...sources[2], name: 'git_log' }];

	expect(find_source('git', many)).toBeUndefined();
	expect(find_source('git_l', many)?.name).toBe('git_log');
	expect(() => parse_watch('git', many)).toThrow('Usage: /watch');
});

test('Tab completion offers source names, then the key= arguments left to give', () => {
	const names = (draft: string) =>
		watch_completion(draft, sources)?.options.map((o) => o.id);

	expect(names('/watch ')).toEqual(['file', 'usage', 'git_status']);
	expect(names('/watch g')).toEqual(['git_status']);
	expect(names('/watch git_status')).toBeUndefined();
	expect(names('/watch nope')).toBeUndefined();
	expect(names('/watch usage ')).toEqual(['scope=']);
	expect(names('/watch usage s')).toEqual(['scope=']);
	expect(names('/watch usage scope=')).toBeUndefined();
	expect(names('/watch usage scope=x ')).toBeUndefined();
	expect(names('/watch file ')).toEqual(['path=']);
	expect(names('/watch git ')).toBeUndefined();
	expect(names('/unwatch ')).toBeUndefined();
});

test('a completion replaces the last word', () => {
	const name = {
		id: 'git_status',
		label: 'git_status',
		description: '',
	};

	const key = { id: 'scope=', label: 'scope=', description: '' };

	expect(apply_completion('/watch g', 'g', name)).toBe(
		'/watch git_status ',
	);
	expect(apply_completion('/watch usage s', 's', key)).toBe(
		'/watch usage scope=',
	);
});
