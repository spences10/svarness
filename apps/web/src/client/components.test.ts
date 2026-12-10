import { MarkdownDocument } from '@svarness/markdown';
import { directive_data_key, type DirectiveData } from '@svarness/ui';
import { brand_text, key_hints, themes } from '@svarness/view';
import type { Component } from 'svelte';
import { render } from 'svelte/server';
import { expect, test } from 'vite-plus/test';
import type { WireMessage, WirePending } from '../wire.ts';
import Composer from './composer.svelte';
import { app_key } from './context.ts';
import WidgetBox from './directives/widget-box.svelte';
import Markdown from './markdown.svelte';
import { box_style } from './primitives/style.ts';
import QueueList from './queue-list.svelte';
import Reply from './reply.svelte';
import Review from './review.svelte';
import StatusLine from './status-line.svelte';
import DetailsHost from './test/details-host.svelte';
import Thinking from './thinking.svelte';
import Transcript from './transcript.svelte';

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
				app_key,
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
	expect(out).toContain('href="https://example.com/"');
	expect(out).toContain('rel="noopener noreferrer"');
	expect(out).not.toContain('javascript:');
	expect(out).toContain('bad');
});

test('relative links point at the server file view, other schemes get no href', () => {
	const out = markdown(
		'[a](docs/web.md#x) [b](file:///etc/passwd) [c](#top)',
	);

	expect(out).toContain('href="/file?path=docs%2Fweb.md"');
	expect(out).not.toContain('file:///');
	expect(out).not.toContain('href="#top"');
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

	expect(out).toContain('border-left:1px solid var(--warning)');
	expect(out).toContain('Warning');
	expect(out).toContain('<strong>gap</strong>');
	expect(out).toContain('core ');
	expect(out).toContain(' 24');
	expect(out).toContain('├─ ');
	expect(out).toContain('util.ts');
	expect(out).toContain('█');
	expect(out).toContain('60%');
	expect(out).toContain('▸ Full log');
	expect(out).toContain('(click to expand)');
	expect(out).toContain('::nope');
});

test('a sparkline chart draws block characters and skips non-numbers', () => {
	const out = markdown(
		':::chart(type=sparkline)\n- a: 1\n- b: 5\n- c: x\n:::',
	);

	expect(out).toContain('▁█');
	expect(out).toContain('1–5');
	expect(out).toContain('1 row skipped');
});

// The same directives as the terminal test in apps/terminal/src/directives,
// drawn by the shared @svarness/ui components through the page's primitives.
test('callout and chart come from @svarness/ui and draw cells as ch and lh', () => {
	const out = markdown(
		[
			':::callout(kind=warning)',
			'Mind the *gap*.',
			':::',
			'',
			':::chart(type=bar, title=Sales)',
			'| item | n |',
			'|---|---|',
			'| kiwi | 10 |',
			'| fig | 5 |',
			'| bad | lots |',
			':::',
		].join('\n'),
	);

	const box =
		'display:flex;flex-direction:column;box-sizing:border-box;min-width:0';

	expect(out).toBe(
		`<div class="md"><div style="${box};padding-right:1ch;padding-left:1ch;border-left:1px solid var(--warning);background:var(--surface);flex-shrink:0">` +
			'<div style="color:var(--warning);font-weight:700">Warning</div> ' +
			'<div class="md"><p>Mind the <strong>gap</strong>.</p></div></div>' +
			`<div style="${box};flex-shrink:0">` +
			'<div style="color:var(--text);font-weight:700">Sales</div> ' +
			'<div style="color:var(--text);white-space:pre">' +
			'<span style="color:var(--muted)">kiwi </span><span style="color:var(--accent)">████████████████████</span> 10 ' +
			'<span style="color:var(--muted)">fig </span><span style="color:var(--accent)">██████████░░░░░░░░░░</span> 5</div> ' +
			'<div style="color:var(--muted)">1 row skipped (not a number)</div></div></div>',
	);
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
		check: { command: 'pnpm test', exitCode: 1, output: 'boom' },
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
	expect(out).toContain('· 6s');
	// One change card only: the marker for a change that does not exist is empty.
	expect(out.match(/class="card change/g)?.length).toBe(1);
});

test('a change card and a file widget highlight code by file extension, and the widget header stays compact', () => {
	const out = reply({
		text: '::change(index=0)\n\n::widget(id=1)',
		changes: [
			{
				path: 'greet.ts',
				status: 'applied',
				created: false,
				diff: ['@@ -1 +1 @@', '- let a = 1;', '+ const a = 2;'],
			},
		],
		widgets: [
			{
				id: 1,
				source: 'file',
				args: { path: 'greet.ts' },
				value: {
					status: 'ok',
					text: 'x',
					data: {
						path: 'greet.ts',
						lines: 2,
						text: 'export const a = 1;\n\treturn a;',
					},
				},
				updated_at: 4_000,
				live: true,
			},
		],
	});

	expect(out).toContain('class="diff-add"');
	expect(out).toContain('<span class="tok-keyword">const</span>');
	expect(out).toContain('<span class="tok-keyword">export</span>');
	expect(out).toContain('class="args"');
	expect(out).not.toContain('updated');
	expect(out).not.toContain('ago');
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
		onact() {},
	});

	expect(out).toContain('src/greet.ts');
	expect(out).toContain('class="diff-add"');
	expect(out).toContain('class="diff-del"');

	for (const label of ['Apply', 'Apply all', 'Edit', 'Decline'])
		expect(out).toContain(`>${label}</button>`);
	expect(out).not.toContain('<textarea');
});

test('a command shows as a card with collapsible output; a pending one is left to review', () => {
	const run = {
		command: 'pnpm test',
		cwd: '/work',
		status: 'done' as const,
		exit_code: 1,
		output: '1 fail <b>\n',
		started_at: 1000,
		ended_at: 2000,
	};

	const out = reply({
		text: '::command(index=0)\n\n::command(index=1)\n\n::command(index=4)',
		commands: [run, { ...run, command: 'make', status: 'pending' }],
	});

	expect(out).toContain('class="card command tone-danger"');
	expect(out).toContain('Failed');
	expect(out).toContain('$ pnpm test');
	expect(out).toContain('exit 1 · 1.0s');
	expect(out).toContain('<details');
	expect(out).toContain('1 fail &lt;b>');
	expect(out.match(/class="card command/g)?.length).toBe(1);
	expect(out).not.toContain('make');
});

test('a command card counts its output lines like the terminal, opens when it failed and folds when it passed', () => {
	const run = {
		command: 'pnpm test',
		cwd: '/work',
		status: 'done' as const,
		exit_code: 0,
		output: 'a\nb\nc\n',
	};

	const passed = reply({
		text: '::command(index=0)',
		commands: [run],
	});

	expect(passed).toContain('Output (3 lines)');
	expect(passed).not.toMatch(/<details[^>]* open/);

	const failed = reply({
		text: '::command(index=0)',
		commands: [{ ...run, exit_code: 1 }],
	});

	expect(failed).toMatch(/<details[^>]* open/);
	expect(failed).toContain('Output (3 lines)');

	const live = reply({
		text: '::command(index=0)',
		commands: [{ ...run, status: 'running' as const }],
	});

	expect(live).toContain('Output (live)');
});

test('a command that prints one file shows its output highlighted, with a numbered gutter kept apart; other output stays plain', () => {
	const run = {
		command: 'cat -n src/a.ts',
		cwd: '/work',
		status: 'done' as const,
		exit_code: 0,
		output: '     1\texport const a = 1;\n     2\t// <b>\n',
	};

	const out = reply({
		text: '::command(index=0)\n\n::command(index=1)',
		commands: [run, { ...run, command: 'cat a.ts | head' }],
	});

	expect(out).toContain('<span class="tok-keyword">export</span>');
	expect(out).toContain('<span class="muted"> 1 </span>');
	expect(out).toContain('&lt;b>');
	// The piped command shows its output as one plain text.
	expect(out).toContain('<pre class="output"> 1 export');
});

test('the command review of a tool call names the tool and arguments, with no folder', () => {
	const out = html(Review, {
		run: {
			command: 'mcp__files__sum {"a":1}',
			cwd: '',
			tool: 'mcp__files__sum',
			status: 'pending',
			reason: 'MCP server files does not mark sum read-only',
			output: '',
		},
		onact: () => {},
	});

	expect(out).toContain('Call tool');
	expect(out).toContain('mcp__files__sum {"a":1}');
	expect(out).not.toContain('$ ');
	expect(out).not.toContain('Run command');
});

test('the command review shows the command, folder and reason, with Run, Run all and Decline', () => {
	const acts: string[] = [];

	const out = html(Review, {
		run: {
			command: 'git push',
			cwd: '/work',
			status: 'pending',
			reason: 'Shell review is Always review',
			output: '',
		},
		onact: (action: string) => acts.push(action),
	});

	expect(out).toContain('Run command');
	expect(out).toContain('in /work');
	expect(out).toContain(
		'Review because: Shell review is Always review',
	);
	expect(out).toContain('$ git push');

	for (const label of ['Run', 'Run all', 'Decline'])
		expect(out).toContain(`>${label}</button>`);
});

test('the question about a branch shows its diffstat, with Merge and Not now and no "all"', () => {
	const out = html(Review, {
		branch: {
			branch: 'agents/scout',
			commits: 2,
			diffstat: ' a.txt | 2 +-',
			busy: false,
			error: 'The merge conflicts in a.txt.',
		},
		onact() {},
	});

	expect(out).toContain('Merge agents/scout?');
	expect(out).toContain('2 commits');
	expect(out).toContain('a.txt | 2 +-');
	expect(out).toContain('The merge conflicts in a.txt.');

	for (const label of ['Merge', 'Not now'])
		expect(out).toContain(`>${label}</button>`);
	expect(out).not.toContain(' all</button>');
	expect(out).not.toContain('>Edit</button>');
});

test('box props map cells to ch and lh, and borders to 1px lines', () => {
	expect(
		box_style({
			flexDirection: 'row',
			gap: 2,
			paddingX: 1,
			paddingY: 2,
			marginTop: 1,
			border: ['left', 'top'],
			borderColor: 'red',
			width: 10,
			height: '50%',
		}),
	).toBe(
		'display:flex;flex-direction:row;box-sizing:border-box;min-width:0;gap:2ch;' +
			'padding-top:2lh;padding-right:1ch;padding-bottom:2lh;padding-left:1ch;' +
			'margin-top:1lh;border-left:1px solid red;border-top:1px solid red;width:10ch;height:50%',
	);
});

const box =
	'display:flex;flex-direction:column;box-sizing:border-box;min-width:0';

test('tree, progress and usage come from @svarness/ui and draw cells as ch and lh', () => {
	expect(
		markdown(
			':::tree(title=src)\n- lib/\n  - util.ts\n- main.ts\n:::',
		),
	).toBe(
		`<div class="md"><div style="${box};flex-shrink:0">` +
			'<div style="color:var(--text);font-weight:700">src</div> ' +
			'<div style="color:var(--text);white-space:pre">' +
			'<span style="color:var(--border)">├─ </span><span style="color:var(--accent);font-weight:700">lib/</span> ' +
			'<span style="color:var(--border)">│ └─ </span>util.ts ' +
			'<span style="color:var(--border)">└─ </span>main.ts</div> </div></div>',
	);
	expect(markdown('::progress(value=3, max=5, label="Steps")')).toBe(
		'<div class="md"><div style="color:var(--text);white-space:pre">' +
			'<span style="color:var(--muted)">Steps </span><span style="color:var(--accent)">' +
			'█'.repeat(12) +
			'░'.repeat(8) +
			'</span> 60%</div></div>',
	);
	expect(markdown('::progress(value=9, max=5)')).toContain(
		'<span style="color:var(--success)">' +
			'█'.repeat(20) +
			'</span> 100%',
	);
});

test('usage reads the data context, says so when there is none, and waits for a promise', () => {
	const usage = {
		totals: {
			turns: 2,
			requests: 3,
			tools: 4,
			input_tokens: 12_000,
			output_tokens: 800,
			cost_usd: 0.0123,
			duration_ms: 4200,
		},
	};

	const source = '::usage(scope=workspace)';

	const doc = (data?: DirectiveData) =>
		html(
			Markdown,
			{ node: MarkdownDocument.parse(source).root },
			data && new Map([[directive_data_key, data]]),
		);

	expect(doc()).toBe(
		'<div class="md"><div style="color:var(--muted)">Usage is not available.</div></div>',
	);
	expect(doc({ usage: () => usage })).toBe(
		'<div class="md"><div style="color:var(--text)"><span style="color:var(--muted)">This workspace ·</span> ' +
			'2 turns · 3 requests · 4 tool calls · 12k in / 800 out · $0.01 · 4.2s</div></div>',
	);
	// A promise has not settled when the page is first drawn.
	expect(doc({ usage: () => Promise.resolve(usage) })).toContain(
		'Loading usage…',
	);
});

test('details render collapsed as a button, and the click handler expands them', () => {
	const out = markdown(
		':::details(summary="Full log")\nLong **text**\n:::',
	);

	expect(out).toBe(
		`<div class="md"><div style="${box};flex-shrink:0">` +
			`<div style="${box};flex-shrink:0;cursor:pointer" role="button" tabindex="0">` +
			'<div style="color:var(--accent)">▸ Full log<span style="color:var(--muted)"> (click to expand)</span></div></div> </div></div>',
	);
	// No DOM here: the host's Box calls the handler once while rendering.
	const node = MarkdownDocument.parse('Long **text**').root;
	const clicked = html(DetailsHost, { node });
	expect(clicked).toContain('▾ Full log');
	expect(clicked).toContain('(click to collapse)');
	expect(clicked).toContain('data-clicked="yes"');
	expect(clicked).toContain('<strong>text</strong>');
	expect(clicked).not.toContain('(click to expand)');
});

test('thinking renders as a collapsed details with the latest line and elapsed time', () => {
	const done = html(Thinking, {
		thinking: {
			text: 'First idea.\nSecond idea.',
			started_at: 0,
			ms: 3400,
		},
		streaming: false,
	});

	expect(done).toBe(
		'<details class="thinking"><summary>Thought for 3s<span class="latest"> · Second idea.</span></summary> <div class="thinking-text"><div class="md"><p>First idea. Second idea.</p></div></div></details>',
	);
	expect(done).not.toContain('open');

	// No reasoning text: the time, and a note in the body.
	const silent = html(Thinking, {
		thinking: { text: '', started_at: 0, ms: 2000 },
		streaming: false,
	});

	expect(silent).toBe(
		'<details class="thinking"><summary>Thought for 2s</summary> <div class="thinking-text"><p>No reasoning text from this provider</p></div></details>',
	);
	// Markdown in the reasoning does not leak into the header.
	expect(
		html(Thinking, {
			thinking: {
				text: '**Writing the link**',
				started_at: 0,
				ms: 2000,
			},
			streaming: false,
		}),
	).toContain('<span class="latest"> · Writing the link</span>');
	// Still thinking: shown even with nothing yet.
	expect(
		html(Thinking, {
			thinking: { text: '', started_at: Date.now() },
			streaming: true,
		}),
	).toContain('Thinking… 0s');
	// A quick finish with nothing to say draws nothing.
	expect(
		html(Thinking, {
			thinking: { text: '', started_at: 0, ms: 100 },
			streaming: false,
		}),
	).toBe('');
});

test('a view marker shows a recorded error as one warning line, and nothing for strangers', () => {
	const hash = 'a'.repeat(64);

	const out = reply({
		text: '::view(index=0)\n\n::view(index=0)\n\n::view(index=5)',
		views: [{ name: 'Lines', hash, data: { n: 1 }, error: 'boom' }],
	});

	expect(out.match(/⚠ view "Lines": boom/g)?.length).toBe(1);

	// Before the bundle is checked, a valid view draws no frame yet, and never
	// one with a malformed hash.
	const pending = reply({
		text: '::view(index=0)',
		views: [{ name: 'Lines', hash, data: {} }],
	});

	expect(pending).not.toContain('<iframe');

	const malformed = reply({
		text: '::view(index=0)',
		views: [{ name: 'Lines', hash: '../x', data: {} }],
	});

	expect(malformed).toContain('⚠ view "Lines": not available');
	expect(malformed).not.toContain('<iframe');
});

test('a pinned widget leaves its reply, and the pinned panel card has a working unpin button', () => {
	const record = {
		id: 1,
		source: 'git_status',
		args: {},
		value: { status: 'ok' as const, text: 'x' },
		updated_at: 1,
		live: true,
	};

	const inline = reply({
		text: '::widget(id=1)',
		widgets: [record],
	});

	expect(inline).toContain('git_status');

	const moved = reply({
		text: '::widget(id=1)',
		widgets: [{ ...record, pinned: true }],
	});

	expect(moved).not.toContain('git_status');

	const context = new Map<unknown, unknown>([
		[
			app_key,
			{
				now: () => 10_000,
				usage: () => Promise.reject(new Error('no')),
				revision: () => 0,
			},
		],
	]);

	const card = html(
		WidgetBox,
		{ widget: record, onclose() {} },
		context,
	);

	expect(card).toContain('aria-label="Unpin widget"');
	expect(html(WidgetBox, { widget: record }, context)).not.toContain(
		'Unpin widget',
	);
});

test('the composer has no Attach or Send button; Enter sends', () => {
	const out = html(Composer, {
		busy: false,
		onsend: () => Promise.resolve(true),
		onerror: () => {},
	});

	expect(out).not.toContain('>Attach<');
	expect(out).not.toContain('type="file"');
	expect(out).not.toContain('type="submit"');
	expect(out).not.toContain('>Send<');
	expect(out).toContain('Enter sends, Shift+Enter adds a line');
});

test('the composer frame shows the status on the left of its top border, the name on the right, and the keys below, as the terminal', () => {
	const props = {
		busy: false,
		status: 'Ready',
		suggestion: '',
		onsend: () => Promise.resolve(true),
		onerror: () => {},
		onkey: () => {},
	};

	const named = html(Composer, {
		...props,
		session_name: 'modular-app-features',
	});

	expect(named).toContain('class="frame-name"');
	expect(named).toContain('>modular-app-features</span>');
	// Ready shows no title, as in the terminal.
	expect(named).not.toContain('frame-title');
	expect(named).toContain(key_hints('web', { idle: true }));
	expect(named).toContain('⇧Tab mode · ^Z undo · F2 settings');
	expect(named).not.toContain('^C quit');
	expect(named).not.toContain('/ commands');
	expect(
		html(Composer, { ...props, session_name: '' }),
	).not.toContain('frame-name');

	const running = html(Composer, {
		...props,
		busy: true,
		session_name: '',
		status: 'Replying… 1m 15s · Esc to stop',
	});

	expect(running).toContain(
		'<span class="frame-title" role="status">Replying… 1m 15s · Esc to stop</span>',
	);
	expect(running).toContain('Enter queue · ^Enter steer · Esc stop');
});

test('while a turn runs the composer names Ctrl+Enter with no Steer button, and queued items show with Edit and ×', () => {
	const busy = html(Composer, {
		busy: true,
		onsend: () => Promise.resolve(true),
		onerror: () => {},
	});

	expect(busy).not.toContain('>Steer<');
	expect(busy).toContain('Ctrl+Enter steers this turn');

	const out = html(QueueList, {
		items: [
			{ id: 1, text: 'later', kind: 'message', images: 2 },
			{ id: 2, text: 'also tests', kind: 'steer', images: 0 },
		],
		onedit: () => {},
		onremove: () => {},
	});

	expect(out).toContain('after the reply');
	expect(out).toContain('later');
	expect(out).toContain('2 images');
	expect(out).toContain('class="steer"');
	expect(out).toContain('next tool step');
	expect(out.match(/aria-label="Edit queued message"/g)).toHaveLength(
		2,
	);
	expect(
		out.match(/aria-label="Remove queued message"/g),
	).toHaveLength(2);
	expect(
		html(QueueList, { items: [], onedit() {}, onremove() {} }),
	).not.toContain('queue');
});

test('the transcript scrolls inside a wrapper and shows no jump pill while following', () => {
	const out = html(Transcript, {
		messages: [{ role: 'user', text: 'hi' }],
		busy: false,
	});

	expect(out).toContain('class="transcript-wrap"');
	expect(out).toContain('class="transcript"');
	expect(out).not.toContain('Jump to bottom');
});

test('a compaction shows as a collapsed card above the kept turn, holding the summary', () => {
	const out = html(Transcript, {
		messages: [
			{ role: 'user', text: 'first' },
			{ role: 'assistant', text: 'one' },
			{
				role: 'user',
				text: 'second',
				compaction: {
					summary: '## Goal\nSpeed up the query.',
					turns: 1,
					tokens_before: 84_000,
					tokens_after: 9000,
					created_at: 1,
					files: [],
					skills: [],
					widgets: [],
				},
			},
		],
		busy: false,
	});

	expect(out).toContain(
		'<details class="compaction"><summary>Compacted 1 turn · 84k → 9.0k tokens</summary>',
	);
	expect(out).toContain('Speed up the query.');
	expect(out.indexOf('class="compaction"')).toBeGreaterThan(
		out.indexOf('one'),
	);
	expect(out.indexOf('class="compaction"')).toBeLessThan(
		out.indexOf('second'),
	);
});

test("a teammate's report shows its text and one collapsed row of its commands, with no markers", () => {
	const run = {
		cwd: '/work',
		status: 'done' as const,
		output: '',
	};

	const out = html(Transcript, {
		messages: [
			{
				role: 'user',
				text: 'Findings: two bugs.',
				commands: [
					{ ...run, command: 'pnpm run lint', exit_code: 0 },
					{ ...run, command: 'pnpm run test', exit_code: 1 },
				],
			},
		],
		busy: false,
	});

	expect(out).toContain('Findings: two bugs.');
	expect(out).toContain(
		'<details class="command-history"><summary class="muted">2 commands run, 1 failed</summary>',
	);
	expect(out).toContain('pnpm run lint');
	expect(out).toContain('- exit 1');
	expect(out).not.toContain('::command');
	expect(out).not.toContain('<button');
});

test('a finished reply shows how long it took; the streaming one does not', () => {
	const messages: WireMessage[] = [
		{ role: 'user', text: 'hi' },
		{ role: 'assistant', text: 'one', took_ms: 2300 },
		{ role: 'assistant', text: 'two', took_ms: 500 },
	];

	const done = html(Transcript, { messages, busy: false });
	expect(done).toContain('Took 2.3s');
	expect(done).toContain('Took 0.5s');

	const running = html(Transcript, { messages, busy: true });
	expect(running).toContain('Took 2.3s');
	expect(running).not.toContain('Took 0.5s');
});

test('the header names the edit mode as the terminal does, with no buttons', () => {
	const props = {
		error: null,
		notice: '',
		connected: true,
		route: 'chat',
	};

	const auto = html(StatusLine, { ...props, mode: 'auto' });

	expect(auto).toContain('Auto-apply edits');
	expect(auto).not.toContain('<button');
	expect(html(StatusLine, { ...props, mode: 'ask' })).toContain(
		'Ask before edits',
	);
	expect(
		html(StatusLine, { ...props, mode: 'auto', connected: false }),
	).toContain('Disconnected');
	expect(auto).toContain(`>${brand_text}<`);
});

test('the header shows the model name as the terminal does, and the page links stay', () => {
	const props = {
		error: null,
		notice: '',
		connected: true,
		route: 'chat',
		mode: 'auto',
	};

	const out = html(StatusLine, {
		...props,
		model: 'DeepSeek V4.1 Flash',
	});

	expect(out).toContain('>DeepSeek V4.1 Flash<');
	expect(out).toContain('href="#/usage"');
	expect(out).toContain('href="#/history"');
	expect(out).toContain('href="#/session"');
	expect(html(StatusLine, props)).not.toContain('class="model"');
});

test('an empty conversation shows the splash: the sign and the facts', () => {
	const out = html(Transcript, {
		messages: [],
		busy: false,
		theme: themes[0],
		splash: {
			animate: false,
			facts: [{ label: 'version', value: 'svarness 1.2.3' }],
		},
	});

	expect(out).toContain('<canvas');
	expect(out.replace(/<[^>]+>/g, '')).toContain('svarness 1.2.3');
});

test('with the Splash setting off, an empty conversation has no sign', () => {
	const out = html(Transcript, { messages: [], busy: false });

	expect(out).not.toContain('<canvas');
});

// Unlike `html`, keeps every newline and space.
const bubble = (text: string) => {
	const body = render(Transcript, {
		props: { messages: [{ role: 'user', text }], busy: false },
	}).body.replace(/<!--[\s\S]*?-->/g, '');

	// Nothing the bubble draws for text or code holds a <div>.
	return /<div class="bubble user">([\s\S]*?)<\/div>/.exec(body)![1];
};

// The text of the typed paragraphs, which keep every character (pre-wrap).
const shown_text = (markup: string) =>
	[...markup.matchAll(/<p class="typed">([\s\S]*?)<\/p>/g)]
		.map((m) => m[1])
		.join('\n')
		.replace(/<[^>]+>/g, '')
		.replace(/&lt;/g, '<')
		.replace(/&gt;/g, '>')
		.replace(/&quot;/g, '"')
		.replace(/&#39;/g, "'")
		.replace(/&amp;/g, '&');

const typed = [
	'\t::widget(id=1)',
	'    ::command(id=1)',
	'a\n\n\t::widget(id=1)',
	'\t:::callout(kind=warning)\n\tDANGER\n\t:::',
	'~~~\n::widget(id=1)\n~~~',
	'std::vec[0] and x:y[1] and a :b[c] d',
	' import x from "y"\nimport {\n  a,\n} from "y"',
	'[1]: http://a.com\n[^note]: text',
	'# comment\n__init__ "_x_" *files*',
	'C:\\*\\_x \\\\server\\share',
	'Traceback:\n    File "a.py"\n        raise X',
	'a:\n  b:\n    - c',
	'[x](javascript:alert(1)) ![i](http://a/b.png)',
	'one\n\n\n\ntwo',
	'{#if a}hi{/if} {@html x} <b>x</b> <Foo bar={1} />',
	'> ```\n> ::widget(id=1)\n> ```',
];

test.each(typed)('your message %j is shown as typed', (text) => {
	const out = bubble(text);

	expect(shown_text(out)).toBe(text);
	// Only text: no link, image, heading, list, callout, widget or warning.
	expect(out).not.toMatch(
		/<(a|img|h\d|ul|ol|li|table|blockquote|figure|section|article|details)[\s>]/,
	);
	expect(out).not.toContain('⚠');
});

test('your message shows fences and inline code as code and the rest as typed', () => {
	const out = bubble(
		'run `pnpm test` *now*\n```ts\nlet x = 1;\n```\n::widget(id=1)',
	);

	expect(out).toContain('<code class="inline">pnpm test</code>');
	expect(out).toContain('<figure class="code">');
	expect(out).toContain('ts</figcaption>');
	expect(out).toContain('let');
	expect(shown_text(out)).toContain('*now*');
	expect(shown_text(out)).toContain('::widget(id=1)');
});

test('a blank line before a fence, at the end of a message, and inside a fence is kept', () => {
	const out = bubble('a\n\n```\nx\n\n```\n\nb\n');

	// The last newline of a pre-wrap paragraph collapses, so each carries one more.
	expect(out).toContain('<p class="typed">a\n\n</p>');
	expect(out).toContain('<p class="typed">\nb\n\n</p>');
	// Inside the fence: "x", then the typed blank line (a <pre> collapses
	// its last newline, so two newlines after x show one empty line).
	expect(out).toContain('<code>x\n\n</code>');
	expect(bubble('```\nx\n```')).toContain('<code>x</code>');
	expect(bubble('a\rb')).toContain('a␍b');
});

test('a long message of your own shows its first lines and a line that opens the rest', () => {
	const text = Array.from({ length: 50 }, (_, i) => `row ${i}`).join(
		'\n',
	);

	const out = bubble(text);

	expect(out).toContain('<details class="diff-more">');
	expect(out).toContain('… 10 more lines</summary>');
	expect(out).toContain('row 39');
	// The hidden rows sit inside the details, after the summary.
	expect(out.indexOf('row 40')).toBeGreaterThan(
		out.indexOf('<summary>'),
	);
	expect(bubble('a\nb')).not.toContain('<details');
});
