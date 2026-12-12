import { describe, expect, it } from 'vite-plus/test';
import {
	doc_href,
	docs_linked_from,
	has_description,
	with_absolute_links,
} from './links.ts';

const repository = 'https://github.com/spences10/svarness/blob/main';
const published = new Set(['file-edits', 'shell']);

describe('doc_href', () => {
	it.each([
		['file-edits.md', '/docs/file-edits'],
		['./shell.md#review', '/docs/shell#review'],
		['releases.md', `${repository}/docs/releases.md`],
		[
			'../packages/local/src/file-edits.ts',
			`${repository}/packages/local/src/file-edits.ts`,
		],
		['../README.md#safety', `${repository}/README.md#safety`],
		[
			'../apps/terminal/src/directives',
			`${repository}/apps/terminal/src/directives`,
		],
	])('%s leads to %s', (written, href) => {
		expect(doc_href(written, 'queue', published)).toBe(href);
	});

	it('checks the local path, not the fragment or the GitHub URL', () => {
		const exists = (path: string) => path === 'src/a file.ts';
		expect(
			doc_href('../src/a%20file.ts#L1', 'shell', published, exists),
		).toBe(`${repository}/src/a%20file.ts#L1`);
		expect(() =>
			doc_href('../missing.ts', 'shell', published, exists),
		).toThrow('docs/shell.md links to a missing file: ../missing.ts');
	});

	it.each(['#review', 'https://example.com/a.md', 'mailto:a@b.c'])(
		'keeps %s as written',
		(written) => {
			expect(doc_href(written, 'shell', published)).toBeUndefined();
		},
	);
});

describe('docs_linked_from', () => {
	it('lists each doc once, and no other link', () => {
		expect(
			docs_linked_from(
				'[a](shell.md) [b](./file-edits.md#x) [a](shell.md#y) [c](../README.md) [w](https://x.y/z.md)',
				'queue',
			),
		).toEqual(['shell', 'file-edits']);
	});

	it('does not read links in a code fence', () => {
		expect(
			docs_linked_from('```md\n[a](a.md)\n```\n\n[b](b.md)', 'queue'),
		).toEqual(['b']);
	});
});

describe('with_absolute_links', () => {
	it('makes every relative link absolute', () => {
		expect(
			with_absolute_links(
				'[g](file-edits.md#x) [r](../README.md) [h](#h)',
				'shell',
				published,
			),
		).toBe(
			`[g](https://svarness.com/docs/file-edits#x) [r](${repository}/README.md) [h](#h)`,
		);
	});
});

describe('has_description', () => {
	it.each([
		['---\ntitle: A\ndescription: B\n---\n', true],
		[
			'---\ntitle: A\ndescription:\n  Wrapped onto a line.\n---\n',
			true,
		],
		['---\ntitle: A\ntags: [x]\n---\n# A\n\ndescription: no', false],
		['# No front matter', false],
	])('%j is %s', (source, expected) => {
		expect(has_description(source)).toBe(expected);
	});
});
