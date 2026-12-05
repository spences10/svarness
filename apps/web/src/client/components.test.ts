import { MarkdownDocument } from '@sth/markdown';
import { expect, test } from 'bun:test';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import type { WireMessage, WirePending } from '../wire';
import { APP } from './context';
import { ago, safe_href, sparkline_points } from './format';
import Markdown from './Markdown.svelte';
import Reply from './Reply.svelte';
import Review from './Review.svelte';
import { theme_vars } from './theme';

// Server output without hydration markers, and with whitespace collapsed as a browser would.
const html = (
	component: Component<any>,
	props: Record<string, unknown>,
	context?: Map<unknown, unknown>,
) =>
	render(component, { props, context })
		.body.replace(/<!--[\s\S]*?-->/g, '')
		.replace(/\s+/g, ' ');

const markdown = (source: string) =>
	html(Markdown, {
		node: MarkdownDocument.parse(source).root,
	});

const reply = (message: Partial<WireMessage> & { text: string }) =>
	html(
		Reply,
		{ message: { role: 'assistant', ...message }, streaming: false },
		new Map([
			[
				APP,
				{
					now: () => 10_000,
					usage: () => Promise.reject(new Error('no')),
					revision: () => 0,
				},
			],
		]),
	);

test('inline nodes become elements, and unsafe links lose their href', () => {
	const out = markdown(
		'A **bold** and _soft_ word, `code`, ~~gone~~ and [site](https://example.com) or [bad](javascript:alert(1)).',
	);
	expect(out).toContain('<strong>bold</strong>');
	expect(out).toContain('<em>soft</em>');
	expect(out).toContain('<code class="inline">code</code>');
	expect(out).toContain('<s>gone</s>');
	expect(out).toContain('href="https://example.com"');
	expect(out).toContain('rel="noopener noreferrer"');
	expect(out).not.toContain('javascript:');
	expect(out).toContain('bad');
});

test('block nodes: headings, lists, tasks, quotes, rules and tables', () => {
	const out = markdown(
		[
			'## Title',
			'',
			'1. one',
			'2. two',
			'',
			'- [x] done',
			'- [ ] todo',
			'',
			'> quoted',
			'',
			'---',
			'',
			'| a | b |',
			'|:--|--:|',
			'| 1 | 2 |',
		].join('\n'),
	);
	expect(out).toContain('<h2>Title</h2>');
	expect(out).toContain('<ol');
	expect(out).toContain('<ul');
	expect(out).toMatch(/<input[^>]*type="checkbox"[^>]*checked/);
	expect(out).toContain('<blockquote>');
	expect(out).toContain('<hr');
	expect(out).toContain('<table>');
	expect(out).toContain('<th style="text-align: left;">a</th>');
	expect(out).toContain('<td style="text-align: right;">2</td>');
});

test('code fences are highlighted with theme classes, and text is escaped', () => {
	const out = markdown(
		'```ts\nconst answer = 42; // <b>\n```\n\n```nope\n<i>x</i>\n```',
	);
	expect(out).toContain('<figcaption>ts</figcaption>');
	expect(out).toContain('class="tok-keyword"');
	expect(out).toContain('class="tok-number"');
	expect(out).toContain('&lt;b>');
	expect(out).toContain('&lt;i>x&lt;/i>');
	expect(out).not.toContain('<b>');
});

test('directives render as DOM: callout, chart, tree, progress, details', () => {
	const out = markdown(
		[
			':::callout(kind=warning)',
			'Mind the **gap**.',
			':::',
			'',
			':::chart(title="Tests")',
			'- core: 24',
			'- model: 18',
			':::',
			'',
			':::tree(title=src)',
			'- lib/',
			'  - util.ts',
			'- main.ts',
			':::',
			'',
			'::progress(value=3, max=5, label="Steps")',
			'',
			':::details(summary="Full log")',
			'Long text',
			':::',
			'',
			'::nope(x=1)',
		].join('\n'),
	);
	expect(out).toContain('callout callout-warning');
	expect(out).toContain('<strong>gap</strong>');
	expect(out).toContain('<svg class="bars"');
	expect(out).toContain('>core</text>');
	expect(out).toContain('>24</text>');
	expect(out).toContain('├─ ');
	expect(out).toContain('util.ts');
	expect(out).toContain('<progress');
	expect(out).toContain('60%');
	expect(out).toContain('<details class="details">');
	expect(out).toContain('<summary>Full log</summary>');
	expect(out).toContain('::nope');
});

test('a sparkline chart draws a polyline and skips non-numbers', () => {
	const out = markdown(
		':::chart(type=sparkline)\n- a: 1\n- b: 5\n- c: x\n:::',
	);
	expect(out).toContain('<polyline');
	expect(out).toContain('1 row skipped');
});

test('a reply shows its change, check and widget at their markers, and nothing for strangers', () => {
	const out = reply({
		text: [
			'Done.',
			'',
			'::change(index=0)',
			'',
			'::change(index=3)',
			'',
			'::check',
			'',
			'::widget(id=1)',
		].join('\n'),
		changes: [
			{
				path: 'greet.ts',
				status: 'applied',
				created: false,
				diff: ['@@ -1 +1 @@', '- old', '+ new'],
			},
		],
		check: { command: 'bun test', exitCode: 1, output: 'boom' },
		widgets: [
			{
				id: 1,
				source: 'file',
				args: { path: 'greet.ts' },
				value: {
					status: 'ok',
					text: 'x',
					data: { path: 'greet.ts', lines: 2, text: 'a\nb' },
				},
				updated_at: 4_000,
				live: true,
			},
		],
	});
	expect(out).toContain('Edited');
	expect(out).toContain('greet.ts');
	expect(out).toContain('class="diff-del"');
	expect(out).toContain('class="diff-add"');
	expect(out).toContain('+1');
	expect(out).toContain('Check failed');
	expect(out).toContain('boom');
	expect(out).toContain('live');
	expect(out).toContain('updated 6s ago');
	// One change card only: the marker for a change that does not exist is empty.
	expect(out.match(/class="card change/g)?.length).toBe(1);
});

test('a pending change is left to the review panel, and an ended widget says so', () => {
	const out = reply({
		text: '::change(index=0)\n\n::widget(id=2)',
		changes: [
			{
				path: 'a.ts',
				status: 'pending',
				created: true,
				diff: ['@@ -0,0 +1 @@', '+ x'],
			},
		],
		widgets: [
			{
				id: 2,
				source: 'git_status',
				args: {},
				value: {
					status: 'ok',
					text: 'x',
					data: {
						branch: 'main',
						entries: [{ status: ' M', path: 'a.ts' }],
					},
				},
				updated_at: 1,
				live: false,
			},
		],
	});
	expect(out).not.toContain('Awaiting review');
	expect(out).toContain('ended');
	expect(out).toContain('last value');
	expect(out).toContain('main');
	expect(out).toContain('a.ts');
});

test('the review panel shows the diff and offers Apply, Apply all, Edit and Decline', () => {
	const pending: WirePending = {
		path: 'src/greet.ts',
		status: 'pending',
		created: false,
		diff: ['@@ -1 +1 @@', '- old line', '+ new line'],
		after: 'new line\n',
	};
	const out = html(Review, {
		pending,
		onapprove() {},
		onapprove_all() {},
		ondecline() {},
	});
	expect(out).toContain('src/greet.ts');
	expect(out).toContain('class="diff-add"');
	expect(out).toContain('class="diff-del"');
	for (const label of ['Apply', 'Apply all', 'Edit', 'Decline'])
		expect(out).toContain(`>${label}</button>`);
	expect(out).not.toContain('<textarea');
});

test('the terminal theme becomes CSS variables', () => {
	const vars = theme_vars({
		name: 'T',
		background: '#000001',
		surface: '#000002',
		text: '#000003',
		muted: '#000004',
		accent: '#000005',
		border: '#000006',
		success: '#000007',
		warning: '#000008',
		danger: '#000009',
		user: '#00000a',
		syntax: { keyword: '#111111' },
		markup: { link: '#222222' },
	});
	expect(vars['--bg']).toBe('#000001');
	expect(vars['--accent']).toBe('#000005');
	expect(vars['--syntax-keyword']).toBe('#111111');
	expect(vars['--link']).toBe('#222222');
	expect(vars['--code']).toBe('#000008');
});

test('small helpers', () => {
	expect(ago(0, 3000)).toBe('3s ago');
	expect(ago(0, 125_000)).toBe('2m ago');
	expect(safe_href('mailto:a@b.c')).toBe('mailto:a@b.c');
	expect(safe_href('javascript:alert(1)')).toBeUndefined();
	expect(safe_href('/relative')).toBeUndefined();
	expect(sparkline_points([1, 3], 10, 10)).toBe('0.0,10.0 10.0,0.0');
});
