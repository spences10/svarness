<script module lang="ts">
	import { team_header, view_marker } from '@svarness/core';
	import { find_spec, specs } from '@svarness/directives';
	import type { ChatMessage } from '@svarness/domain';
	import { MarkdownDocument } from '@svarness/markdown';

	export const gallery_pages = [
		'Inline',
		'Blocks',
		'Activity',
		'Live',
		'Notices',
	] as const;

	const examples = (inline: boolean) =>
		specs
			.filter(
				(spec) =>
					!spec.internal && (spec.kind === 'inline') === inline,
			)
			.map((spec) => spec.example)
			.join(inline ? ' · ' : '\n\n');

	const inline = MarkdownDocument.parse(
		[
			examples(true),
			':status[Queued](kind=info) :status[Pending](kind=warning) :status[Failed](kind=danger)',
			'*Strong*, _emphasis_, `code` and [a link](https://svarness.com).',
			'| Task | Result |\n|---|---|\n| Format | :status[Passed](kind=success) |\n| Tests | :status[Failed](kind=danger) |',
			'```ts\nexport const sum = (a: number, b: number) => a + b;\n```',
		].join('\n\n'),
	);

	const block_examples = MarkdownDocument.parse(examples(false));

	const report =
		team_header('m1', 'result', 'agent "review"') +
		'\nThe empty list needs a test.';

	const activity: ChatMessage[] = [
		{ role: 'user', text: 'Fix the failing test.' },
		{
			role: 'user',
			text: report,
			delivery: [{ length: report.length, commands: 0, team: true }],
		},
		{
			role: 'assistant',
			thinking: {
				text: 'Compare the result with the expected sum.',
				started_at: 0,
				ms: 1200,
			},
			text: ['skill', 'command', 'change', 'check']
				.map((name) => find_spec(name)?.example)
				.join('\n\n'),
			reads: [{ at: 0, path: 'sum.ts', failed: false }],
			commands: [
				{
					command: 'pnpm test',
					cwd: '/demo',
					status: 'done',
					exit_code: 1,
					output: 'Expected 5, received -1',
				},
			],
			changes: [
				{
					path: 'sum.ts',
					status: 'applied',
					before: 'return a - b;\n',
					after: 'return a + b;\n',
				},
			],
			check: {
				command: 'pnpm test',
				exitCode: 0,
				output: '2 tests passed',
			},
		},
	];
</script>

<script lang="ts">
	import type { Theme } from '@svarness/presentation';
	import { Callout, Chart, Progress } from './blocks.ts';
	import Markdown from './markdown.svelte';
	import Messages from './messages.svelte';
	import NoticeBox from './notice-box.svelte';
	import {
		set_block_theme,
		set_directive_data,
		ticker,
	} from './primitives.ts';
	import Reply from './reply/content.svelte';
	import WidgetBox from './widgets/box.svelte';

	let {
		page,
		theme,
		width,
		badge,
	}: {
		page: (typeof gallery_pages)[number];
		theme: Theme;
		width: number;
		badge: string;
	} = $props();

	set_block_theme(() => theme);

	set_directive_data({
		badge_style: () => badge,
		usage: () => ({
			totals: {
				turns: 3,
				requests: 4,
				tools: 5,
				input_tokens: 840,
				output_tokens: 160,
				cost_usd: 0.01,
				duration_ms: 2400,
			},
		}),
	});

	const tick = ticker(1000);
	const done = $derived(tick() % 11);
</script>

{#if page === 'Inline'}
	<Markdown node={inline.root} {theme} />
{:else if page === 'Blocks'}
	<Markdown node={block_examples.root} {theme} />
	<Chart
		type="sparkline"
		title="Test duration"
		rows={[1, 4, 3, 8, 6, 2].map((value, i) => ({
			label: String(i),
			value,
		}))}
	/>
	<Callout kind="info" text="No files changed." />
	<Callout
		kind="warning"
		text="The workspace has uncommitted changes. Review the diff before switching branches."
	/>
	<Callout kind="danger" text="The build failed." />
{:else if page === 'Activity'}
	<Messages
		messages={activity}
		replying={false}
		{theme}
		{width}
		max_lines={12}
		folds_open={undefined}
	/>
{:else if page === 'Live'}
	<Progress label="Build" value={done} max={10} />
	<WidgetBox
		{theme}
		widget={{
			id: 1,
			source: 'build',
			args: {},
			updated_at: Date.now(),
			value: {
				status: done === 10 ? 'ok' : 'running',
				text: `${done} of 10 jobs complete`,
			},
		}}
	/>
	<Reply
		{theme}
		streaming={false}
		message={{
			role: 'assistant',
			text: view_marker(0),
			views: [
				{
					name: 'Generated view',
					template:
						'<Box gap={1}><Tree title="Source" paths={data.files} /><Progress label="Tests" value={data.passed} max={10} /></Box>',
					data: {
						files: ['src/sum.ts', 'src/sum.test.ts'],
						passed: 8,
					},
				},
			],
		}}
	/>
{:else}
	<NoticeBox
		{theme}
		notice={[
			[{ role: 'heading', text: 'Workspace checks' }],
			{
				directive: 'progress',
				args: { label: 'Completed', value: 80 },
			},
			{
				directive: 'chart',
				args: { type: 'bar' },
				body: ['Passed: 7', 'Failed: 1'],
			},
			{
				directive: 'callout',
				args: { kind: 'warning' },
				body: 'One check failed.',
			},
			{
				directive: 'details',
				args: { summary: 'Failure log' },
				body: 'Expected 5, received -1',
			},
		]}
	/>
{/if}
