import { expect, test } from 'vite-plus/test';
import {
	mention_index,
	mention_line,
	mention_results,
} from './mention-search.ts';
import {
	address_draft,
	insert_mention,
	mention_at,
	mention_parts,
	message_body,
	recent_mentions,
	update_address,
} from './mentions.ts';

const entries = [
	'docs/command-picker.md',
	'ui/command-picker.ts',
	'ui/command.ts',
	'command',
	'README',
];

const find = (query: string, recent: string[] = []) =>
	mention_results(mention_index(entries), query, recent).map(
		(row) => row.path,
	);

test('rank exact, prefix, fuzzy filename and path matches across folders', () => {
	expect(find('command')[0]).toBe('command');
	expect(find('cmdpick')).toEqual([
		'ui/command-picker.ts',
		'docs/command-picker.md',
	]);
	expect(find('uicmd')).toContain('ui/command.ts');

	const [entry] = mention_index(['ui/command-picker.ts']).filter(
		(row) => !row.folder,
	);

	const highlighted = (query: string) =>
		mention_line(entry, query)
			.filter((r) => r.hit)
			.map((r) => r.text)
			.join('');

	expect(highlighted('cmdpick')).toBe('cmdpick');
	expect(highlighted('uicmd')).toBe('cmdui');
});

test('a contiguous match beats scattered letters and highlights the same occurrence', () => {
	const index = mention_index([
		'p-i-c-k.ts',
		'zipPicker.ts',
		'pic.ts',
		'kcIp.ts',
	]);

	const matches = mention_results(index, 'PiCk', []);

	expect(matches.map((row) => row.name)).toEqual([
		'zipPicker.ts',
		'p-i-c-k.ts',
	]);
	expect(
		mention_line(matches[0], 'PiCk')
			.filter((run) => run.hit)
			.map((run) => run.text),
	).toEqual(['Pick']);
});

test('bare @ surfaces recent references and edits, then direct children, with no stale entries', () => {
	const recent = recent_mentions([
		{ role: 'user', text: 'see @docs/command-picker.md @gone' },
		{
			role: 'assistant',
			text: '',
			changes: [{ path: 'ui/command.ts', status: 'applied' }],
		},
	]);

	expect(find('', recent)).toEqual([
		'ui/command.ts',
		'docs/command-picker.md',
		'docs/',
		'ui/',
		'README',
		'command',
	]);
});

test('code examples are literal for completion, previews and recent files', () => {
	const draft = [
		'👋 @before `see @inline` and ``try ` @nested``',
		'````ts',
		'// @inside',
		'```',
		'// @stillInside',
		'````',
		'`example @"unfinished` @after',
	].join('\n');

	for (const name of [
		'@inline',
		'@nested',
		'@inside',
		'@stillInside',
	])
		expect(
			mention_at(draft, draft.indexOf(name) + 2),
		).toBeUndefined();

	expect(mention_at(draft, draft.length)).toMatchObject({
		start: draft.indexOf('@after'),
		query: 'after',
	});
	expect(
		mention_parts(draft)
			.map((part) => part.text)
			.join(''),
	).toBe(draft);
	expect(recent_mentions([{ role: 'user', text: draft }])).toEqual([
		'after',
		'before',
	]);
});

test.each(['try `read @fi', '```ts\n// @fi'])(
	'no picker while typing an unfinished example: %s',
	(draft) => {
		expect(mention_at(draft, draft.length)).toBeUndefined();
	},
);

test('only the selected agent token routes the message, not another matching name', () => {
	const draft = 'read @scout with @sc';

	const { text, address } = address_draft(
		draft,
		mention_at(draft, draft.length)!,
		{
			name: 'scout',
			kind: 'Agent',
			detail: 'local',
			send: async () => 'sent',
		},
	);

	expect(text).toBe('read @scout with @scout ');
	expect(message_body(text, address!).trim()).toBe(
		'read @scout with',
	);
	expect(
		update_address(address!, text, 'read @scout with @scout2 '),
	).toBeUndefined();
	expect(
		update_address(address!, text, 'read @scout with '),
	).toBeUndefined();
});

test('Tab browses inside the quotes; Enter finishes the folder and preserves the draft suffix', () => {
	const draft = 'see @my next';
	const mention = mention_at(draft, 7)!;
	const browse = insert_mention(draft, mention, 'my docs/', true);
	expect(mention_at(browse.text, browse.caret)?.directory).toBe(
		'my docs/',
	);
	const picked = insert_mention(draft, mention, 'my docs/', false);
	expect(picked.text).toBe('see @"my docs/" next');
	expect(picked.text.slice(picked.caret)).toBe('next');
	expect(mention_at(picked.text, picked.caret)).toBeUndefined();
	expect(
		mention_parts('a@b.com @"my docs/"').map((p) => p.path),
	).toEqual([undefined, 'my docs/']);
	expect(mention_at('/watch @foo', 11)).toBeUndefined();
});
